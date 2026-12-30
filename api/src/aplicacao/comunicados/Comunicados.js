import { Comunicado } from '../../dominio/comunicados/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso dos comunicados livres. Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioComunicados da ligação do pedido (consultas e emTransaccao)
 *   portal       { alunosPermitidos(u) }  os alunos que a conta do portal pode ver (para o feed)
 *   camel        converte as linhas para camelCase
 *
 * Auditoria: as operações que mudam dados registam o evento na unidade de trabalho e o ObservadorAuditoria grava-o.
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoComunicados {
  constructor({ repositorio, portal, camel }) {
    Object.assign(this, { repositorio, portal, camel });
  }

  get consultas() { return this.repositorio.consultas; }

  /** O comunicado da escola (um só), já em camelCase; lança NaoEncontrado se não existir. */
  async obter(u, id) {
    const c = await this.consultas.obter(id, u.escolaId);
    Comunicado.existe(c);
    return this.camel(c);
  }

  /** A linha gravada (estado), para as transições; lança NaoEncontrado se não existir. */
  async carregar(u, id) {
    const c = await this.consultas.linha(id, u.escolaId);
    Comunicado.existe(c);
    return c;
  }

  /** Confirma que as turmas e os níveis dos destinos são desta escola (regra do domínio). */
  async validarDestinos(destinos) {
    const refs = (tipo) => destinos.filter((d) => d.tipo === tipo).map((d) => d.ref);
    const [turmasEmFalta, niveisEmFalta] = await Promise.all([
      this.consultas.turmasEmFalta(refs('turma')), this.consultas.niveisEmFalta(refs('nivel')),
    ]);
    Comunicado.exigirDestinosValidos({ turmasEmFalta, niveisEmFalta });
  }

  /** O contexto do portal da conta: perfil, turmas e níveis dos educandos (para a audiência do feed). */
  async contextoPortal(u) {
    const alunos = (await this.portal.alunosPermitidos(u)).map((a) => a.id);
    const { turmas, niveis } = await this.consultas.contextoDoPortal(alunos);
    return { perfil: u.perfil, turmas, niveis };
  }
}

/** A lista de comunicados da escola (gestão da direcção). */
export class ListarComunicados extends CasoDeUsoComunicados {
  async executar(u) { return this.camel(await this.consultas.listar(u.escolaId)); }
}

/** Escreve um comunicado novo (nasce em rascunho). Idempotente pela cadeia (Idempotency-Key). */
export class CriarComunicado extends CasoDeUsoComunicados {
  async executar(u, d) {
    await this.validarDestinos(d.destinos);
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const novo = await uow.inserir(u.escolaId, u.id, d);
      await uow.gravarDestinos(novo, d.destinos);
      eventos.registar(new DadosAlterados(u, { entidade: 'comunicado', entidadeId: novo, accao: 'criar',
        depois: { titulo: d.titulo, destinos: d.destinos } }));
      return novo;
    });
    return this.obter(u, id);
  }
}

/** Um comunicado da escola, com os destinos e os números de leitura. */
export class ObterComunicado extends CasoDeUsoComunicados {
  async executar(u, id) { return this.obter(u, id); }
}

/** Altera um comunicado (enquanto não está arquivado). Editar um já publicado fica na auditoria. */
export class EditarComunicado extends CasoDeUsoComunicados {
  async executar(u, id, d) {
    const c = await this.carregar(u, id);
    Comunicado.exigirEditavel(c);
    if (d.destinos) await this.validarDestinos(d.destinos);
    const publicado = Comunicado.estado(c).publicado;
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.actualizar(id, d);
      if (d.destinos) { await uow.apagarDestinos(id); await uow.gravarDestinos(id, d.destinos); }
      eventos.registar(new DadosAlterados(u, { entidade: 'comunicado', entidadeId: id,
        accao: publicado ? 'editar_publicado' : 'editar', depois: { titulo: d.titulo, destinos: d.destinos } }));
    });
    return this.obter(u, id);
  }
}

/** Publica um comunicado (só a partir do rascunho): passa a aparecer no portal e no início da equipa. */
export class PublicarComunicado extends CasoDeUsoComunicados {
  async executar(u, id) {
    const c = await this.carregar(u, id);
    const estado = Comunicado.publicar(c);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.mudarEstado(id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'comunicado', entidadeId: id, accao: 'publicar' }));
    });
    return this.obter(u, id);
  }
}

/** Arquiva um comunicado (deixa de aparecer e já não se pode alterar). */
export class ArquivarComunicado extends CasoDeUsoComunicados {
  async executar(u, id) {
    const c = await this.carregar(u, id);
    const estado = Comunicado.arquivar(c);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.mudarEstado(id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'comunicado', entidadeId: id, accao: 'arquivar' }));
    });
    return this.obter(u, id);
  }
}

/** O recibo de leitura: quem já leu (e confirmou) o comunicado. */
export class LeiturasComunicado extends CasoDeUsoComunicados {
  async executar(u, id) {
    await this.carregar(u, id);
    return this.camel(await this.consultas.leituras(id, u.escolaId));
  }
}

/** Os comunicados publicados dirigidos à conta do portal, com a contagem dos não lidos. */
export class ComunicadosDoPortal extends CasoDeUsoComunicados {
  async executar(u) {
    const { perfil, turmas, niveis } = await this.contextoPortal(u);
    const comunicados = this.camel(await this.consultas.feed(u.id, perfil, turmas, niveis));
    return { naoLidos: comunicados.filter((c) => !c.lido).length, comunicados };
  }
}

/** Marca como lidos (ou todos) os comunicados do portal; «confirmar» para os que o exigem. */
export class MarcarComunicadosLidos extends CasoDeUsoComunicados {
  async executar(u, { comunicados, confirmar } = {}) {
    const { perfil, turmas, niveis } = await this.contextoPortal(u);
    await this.consultas.marcarLidos(u.id, perfil, turmas, niveis, comunicados ?? null, confirmar ?? false);
    return new ComunicadosDoPortal(this).executar(u);
  }
}

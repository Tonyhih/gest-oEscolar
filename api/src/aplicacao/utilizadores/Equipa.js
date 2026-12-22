import { naoEncontrado } from '../../middleware/erros.js';
import { Equipa } from '../../dominio/equipa/index.js';
import { publico } from '../../vistas/utilizadores/publico.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso da equipa (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioUtilizadores da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (cabeçalho dos documentos)
 *   credenciais  { gerarHash(texto), gerarSenha() }
 *   cabecalho    { dadosEscola(bd, escolaId) }
 *   pdf          { listaCredenciais(d) }
 *   relogio      { hoje() }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoEquipa {
  constructor({ repositorio, ligacao, credenciais, cabecalho, pdf, relogio }) {
    Object.assign(this, { repositorio, ligacao, credenciais, cabecalho, pdf, relogio });
  }

  get consultas() { return this.repositorio.consultas; }

  /**
   * Nova palavra-passe provisória, gerada pelo sistema: a pessoa entra com ela e escolhe logo uma só sua (a troca é
   * obrigatória no primeiro acesso). Guardada só em hash e devolvida uma única vez, para o director a entregar.
   * Se se perder, gera-se outra (volta a ser provisória).
   */
  async senhaProvisoria() {
    const palavraPasse = this.credenciais.gerarSenha();
    return {
      palavraPasse,
      campos: { palavra_passe_hash: await this.credenciais.gerarHash(palavraPasse), trocar_palavra_passe: true, senha_gerida: false },
    };
  }
}

/** RF07: a equipa da escola, com o nome de utilizador gerado (4 números). */
export class ListarEquipa extends CasoDeUsoEquipa {
  executar(u, filtros) { return this.consultas.equipa(u.escolaId, filtros); }
}

/**
 * RF07: cria um utilizador na escola do director, com o nome de utilizador (gerado na base de dados) e a
 * palavra-passe provisória; um professor recebe logo a ficha em professores.
 */
export class CriarUtilizador extends CasoDeUsoEquipa {
  async executar(u, { nome, email, telefone, perfil }) {
    if (telefone) Equipa.exigirTelefoneLivre(telefone, await this.consultas.telefonesOcupados([telefone]));
    const { palavraPasse, campos } = await this.senhaProvisoria();
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const novo = await uow.inserirUtilizador({ escola_id: u.escolaId, nome, email: email ?? null, telefone: telefone ?? null, perfil, ...campos });
      if (perfil === 'professor') await uow.inserirProfessor({ escola_id: u.escolaId, utilizador_id: novo.id });
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: novo.id, accao: 'criar', depois: publico(novo) }));
      return { utilizador: publico(novo), palavraPasse };
    });
  }
}

/**
 * Importa uma lista (do Excel) e gera as credenciais de cada pessoa. As linhas com problemas ficam de fora,
 * com o motivo (regra da Equipa); as outras são criadas numa só transacção. As palavras-passe só agora.
 */
export class ImportarEquipa extends CasoDeUsoEquipa {
  async executar(u, linhas) {
    const emails = linhas.map((l) => l.email?.toLowerCase()).filter(Boolean);
    const { aCriar, recusadas } = Equipa.separarImportacao(linhas, {
      agentes: await this.consultas.numerosDeAgente(u.escolaId), emails: await this.consultas.emailsComConta(emails),
      telefones: await this.consultas.telefonesOcupados(linhas.map((l) => l.telefone).filter(Boolean)),
    });
    // Os hashes calculam-se antes (em paralelo), para a transacção ser curta
    const senhas = await Promise.all(aCriar.map(() => this.senhaProvisoria()));
    const criados = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const res = [];
      for (const [i, l] of aCriar.entries()) {
        const { palavraPasse, campos } = senhas[i];
        const novo = await uow.inserirUtilizador({
          escola_id: u.escolaId, nome: l.nome, email: l.email ?? null, telefone: l.telefone ?? null, perfil: l.perfil, ...campos,
        });
        if (l.perfil === 'professor') await uow.inserirProfessor({ escola_id: u.escolaId, utilizador_id: novo.id, numero_agente: l.numeroAgente });
        res.push({ linha: l.linha, utilizador: publico(novo), numeroAgente: l.numeroAgente ?? null, palavraPasse });
      }
      if (res.length) {
        eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', accao: 'importar', depois: { contas: res.length, recusadas: recusadas.length } }));
      }
      return res;
    });
    return { criados, recusadas };
  }
}

/** RF09: alterar o nome ou o telemóvel, ou desactivar. O histórico (notas lançadas) mantém-se. */
export class ActualizarUtilizador extends CasoDeUsoEquipa {
  async executar(u, id, { nome, estado, telefone }) {
    Equipa.exigirNaoSeDesactivar(u, id, estado);
    if (telefone) Equipa.exigirTelefoneLivre(telefone, await this.consultas.telefonesOcupados([telefone], id));
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.utilizador(id, u.escolaId);
      if (!antes) throw naoEncontrado('Utilizador');
      if (telefone !== undefined) Equipa.exigirContaDaEquipa(antes);
      if (antes.perfil === 'director' && antes.estado !== 'activo' && estado === 'activo') {
        Equipa.exigirReactivacaoPermitida(antes, estado, await uow.outroDirectorActivo(u.escolaId, id));
      }
      let depois = await uow.actualizarNomeEstado(id, u.escolaId, { nome, estado });
      if (telefone !== undefined) depois = await uow.actualizarTelefone(id, u.escolaId, telefone);
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: id, accao: 'actualizar', antes: publico(antes), depois: publico(depois) }));
      return publico(depois);
    });
  }
}

/** RF08: palavra-passe provisória nova para uma conta da equipa (troca no primeiro acesso); as sessões abertas dessa conta terminam. */
export class ReporPalavraPasse extends CasoDeUsoEquipa {
  async executar(u, id) {
    Equipa.exigirOutraConta(u, id);
    const { palavraPasse, campos } = await this.senhaProvisoria();
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const r = await uow.reporPalavraPasse(id, u.escolaId, campos);
      if (!r) throw naoEncontrado('Utilizador');
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: id, accao: 'repor_palavra_passe' }));
      return { nomeUtilizador: r.nome_utilizador, palavraPasse };
    });
  }
}

/** Lista de acessos da equipa em PDF (só o director), sem palavras-passe. Cada exportação fica na auditoria. */
export class ListaDeAcessosPdf extends CasoDeUsoEquipa {
  async executar(u) {
    Equipa.exigirDirector(u);
    const linhas = (await this.consultas.equipaParaAcessos(u.escolaId, u.id)).map(Equipa.linhaDeAcesso);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'utilizador', accao: 'exportar_credenciais', depois: { contas: linhas.length } }));
    return this.pdf.listaCredenciais({ escola: await this.cabecalho.dadosEscola(this.ligacao, u.escolaId), hoje: this.relogio.hoje(), director: u.nome, linhas });
  }
}

import { camel } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { dataUrl, lerImagemDataUrl } from '../../util/imagem.js';
import { CONTACTOS } from '../../repositorios/RepositorioEscola.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

// Dados da escola: o decreto de criação e as regras do portal (Configuração › Dados da escola), os contactos
// que aparecem no portal, a autorização dos subdirectores para criar turmas e o logótipo. O logótipo é uma
// imagem pequena (reduzida no navegador) por escola; muda-o a direcção da escola ou o administrador da
// plataforma na página Escolas. Aparece no cabeçalho da app, do portal e das pautas impressas.

/** Tamanho máximo do logótipo (já reduzido no navegador). */
export const MAX_LOGOTIPO = 70000;

/** Valida a imagem do logótipo: { tipo, base64 }. */
export function lerLogotipo(imagem) {
  return lerImagemDataUrl(imagem, MAX_LOGOTIPO, {
    tipo: 'O logótipo tem de ser uma imagem JPEG, PNG ou WebP.',
    grande: 'O logótipo é grande demais: reduza-o e tente de novo.',
    invalida: 'O ficheiro não é uma imagem válida.',
  });
}

/**
 * Base dos casos de uso dos dados da escola (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioEscola da ligação do pedido (consultas e emTransaccao)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoEscola {
  constructor({ repositorio }) {
    Object.assign(this, { repositorio });
  }

  get consultas() { return this.repositorio.consultas; }
}

/** A ficha da escola do utilizador. */
export class ObterDadosEscola extends CasoDeUsoEscola {
  async executar(u) {
    return camel(await this.consultas.dadosDaEscola(u.escolaId));
  }
}

/**
 * Muda o decreto, o limite do aviso de faltas, as propinas no portal do aluno, os contactos enviados ('' apaga) e o
 * que os certificados levam: quem dá o visto ('' apaga), a fórmula do técnico médio e a data de nascimento.
 */
export class ActualizarDadosEscola extends CasoDeUsoEscola {
  async executar(u, dados) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.actualizarDados(u.escolaId, dados);
      for (const campo of Object.keys(CONTACTOS)) {
        if (dados[campo] !== undefined) await uow.actualizarContacto(u.escolaId, campo, dados[campo] || null);
      }
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'actualizar_dados', depois: dados }));
    });
    return new ObterDadosEscola(this).executar(u);
  }
}

/**
 * Só o director: autoriza (ou não) cada subdirector a criar turmas e a secretaria a criar, ao criar uma turma, a
 * classe, o curso e o plano do catálogo que faltam.
 */
export class AutorizarTurmas extends CasoDeUsoEscola {
  async executar(u, { pedagogico, administrativo, secretaria }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const linha = await uow.autorizarTurmas(u.escolaId, { pedagogico, administrativo, secretaria });
      const r = { pedagogico: linha.subpedagogico_cria_turmas, administrativo: linha.subadministrativo_cria_turmas,
                  secretaria: linha.secretaria_cria_planos };
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'autorizar_turmas', depois: r }));
      return r;
    });
  }
}

/** { imagem } com o logótipo da escola, ou { imagem: null } se ainda não tiver. */
export class ObterLogotipo extends CasoDeUsoEscola {
  async executar(escolaId) {
    const r = await this.consultas.logotipo(escolaId);
    return { imagem: r ? dataUrl(r.tipo, r.b64) : null };
  }
}

export class GuardarLogotipo extends CasoDeUsoEscola {
  async executar(u, escolaId, { imagem }) {
    const logotipo = lerLogotipo(imagem);
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      if (!(await uow.existeEscola(escolaId))) throw naoEncontrado('Escola');
      await uow.gravarLogotipo(escolaId, logotipo, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: escolaId, accao: 'logotipo' }));
      return { logotipo: true };
    });
  }
}

export class ApagarLogotipo extends CasoDeUsoEscola {
  async executar(u, escolaId) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      if (await uow.apagarLogotipo(escolaId)) {
        eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: escolaId, accao: 'apagar_logotipo' }));
      }
      return { logotipo: false };
    });
  }
}

import { naoEncontrado, regra } from '../../middleware/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { AcessoNotas, EscalaNotas, RegraTransicao, regimeDaTurma } from '../../dominio/avaliacao/index.js';

/** Sem o módulo do conselho (testes unitários): ninguém tem o acesso mestre do conselho e não há votos. */
const SEM_CONSELHO = Object.freeze({ acessoMestre: async () => false, refazerVotos: async () => null });

/**
 * Base dos casos de uso das notas: recebe as dependências (injecção manual, sem framework) e junta as
 * verificações que todos fazem. Cada caso de uso tem um método `executar(utilizador, dados)`.
 *
 * Dependências:
 *   repositorio  RepositorioNotas da ligação do pedido
 *   turmas       { obterAcessivel(u, id), disciplinas(turma) } (módulo de turmas, ainda não migrado)
 *   conselho     { acessoMestre(turmaId), refazerVotos(cliente, dados) } (conselho de notas: o acesso mestre do
 *                director de turma no dia do conselho, e os votos das notas que mudam)
 *
 * Auditoria e avisos (Fase 4, F4.2 e F4.3): os casos de uso não os chamam. Registam o evento do domínio na unidade de
 * trabalho (emTransaccao(async (uow, eventos) => ...)) e os observadores gravam a auditoria e criam os avisos às
 * famílias na mesma transacção.
 */
export class CasoDeUsoNotas {
  constructor({ repositorio, turmas, conselho = SEM_CONSELHO }) {
    this.repositorio = repositorio;
    this.turmas = turmas;
    this.conselho = conselho;
  }

  /**
   * Liskov (F4.5): o regime só responde se permite a operação e porquê; quem recusa é o caso de uso (422).
   * @param {import('../../dominio/avaliacao/regimes.js').RegimeAvaliacao} regime
   * @param {'notasNumericas'|'avaliacaoDescritiva'|'exame'|'notasTrimestrais'} operacao
   */
  exigirDoRegime(regime, operacao) {
    if (!regime.permite(operacao)) throw regra(regime.motivoDaRecusa(operacao));
  }

  /** A turma, se o utilizador lhe tem acesso, com as regras da classe já em objectos. */
  async turma(u, turmaId) {
    const turma = await this.turmas.obterAcessivel(u, turmaId);
    // Só o director de turma pode ter o acesso mestre do conselho (e só na turma que dirige)
    const mestreConselho = u.perfil === 'professor' && turma.ehDirectorTurma && await this.conselho.acessoMestre(turmaId);
    return {
      turma,
      regime: regimeDaTurma(turma),
      escala: new EscalaNotas(turma.escala_maxima),
      transicao: RegraTransicao.daTurma(turma),
      acesso: new AcessoNotas(u, { mestreConselho }),
    };
  }

  async exigirDisciplinaDoPlano(turma, disciplinaId) {
    const d = (await this.turmas.disciplinas(turma)).find((x) => x.id === disciplinaId);
    if (!d) throw naoEncontrado('Disciplina da turma');
    return d;
  }

  /**
   * Mudaram notas destas matrículas: refaz os votos do conselho que as usam (recusa com a acta fechada). Corre na
   * transacção que gravou as notas; o que mudar nos votos fica na auditoria do conselho.
   */
  async refazerVotos(uow, eventos, u, turma, disciplinaId, matriculas) {
    const ids = [...new Set(matriculas)];
    if (!ids.length) return;
    const r = await this.conselho.refazerVotos(uow.cliente, { turma, disciplinaId, matriculas: ids, utilizador: u });
    if (r) {
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: r.conselhoId, accao: 'votar',
        depois: { votos: r.votos, porNotaAlterada: true } }));
    }
  }

  async exigirMatriculasDaTurma(turma, matriculas) {
    const activas = await this.repositorio.contarMatriculasActivas(turma.id, matriculas);
    if (activas !== new Set(matriculas).size) throw regra('Há matrículas que não pertencem a esta turma ou não estão activas.');
  }

  /** A grelha de uma disciplina, com o estado do trimestre nesta turma (publicado; aberto, com o prazo prolongado da turma). */
  async grelha(turma, disciplinaId, trimestre) {
    const { publicado, aberto } = await this.repositorio.estadoTrimestre(turma, trimestre);
    return { linhas: await this.repositorio.grelha(turma, disciplinaId, trimestre), publicada: publicado, aberto };
  }
}

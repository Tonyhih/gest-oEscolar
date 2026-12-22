import { naoEncontrado, regra } from '../../middleware/erros.js';
import { AcessoNotas, EscalaNotas, RegraTransicao, regimeDaTurma } from '../../dominio/avaliacao/index.js';

/**
 * Base dos casos de uso das notas: recebe as dependências (injecção manual, sem framework) e junta as
 * verificações que todos fazem. Cada caso de uso tem um método `executar(utilizador, dados)`.
 *
 * Dependências:
 *   repositorio  RepositorioNotas da ligação do pedido
 *   turmas       { obterAcessivel(u, id), disciplinas(turma) } (módulo de turmas, ainda não migrado)
 *
 * Auditoria e avisos (Fase 4, F4.2 e F4.3): os casos de uso não os chamam. Registam o evento do domínio na unidade de
 * trabalho (emTransaccao(async (uow, eventos) => ...)) e os observadores gravam a auditoria e criam os avisos às
 * famílias na mesma transacção.
 */
export class CasoDeUsoNotas {
  constructor({ repositorio, turmas }) {
    this.repositorio = repositorio;
    this.turmas = turmas;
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
    return {
      turma,
      regime: regimeDaTurma(turma),
      escala: new EscalaNotas(turma.escala_maxima),
      transicao: RegraTransicao.daTurma(turma),
      acesso: new AcessoNotas(u),
    };
  }

  async exigirDisciplinaDoPlano(turma, disciplinaId) {
    const d = (await this.turmas.disciplinas(turma)).find((x) => x.id === disciplinaId);
    if (!d) throw naoEncontrado('Disciplina da turma');
    return d;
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

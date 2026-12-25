import { RegraViolada, conflito, regra } from '../partilhado/erros.js';

/** Estado do trimestre de uma turma: aberto para lançamento e/ou já publicado (RF24, RF30). */
export class EstadoTrimestre {
  #aberto;
  #publicado;

  constructor({ aberto = false, publicado = false } = {}) {
    this.#aberto = Boolean(aberto);
    this.#publicado = Boolean(publicado);
    Object.freeze(this);
  }

  get aberto() { return this.#aberto; }
  get publicado() { return this.#publicado; }

  /** Lançamento livre: trimestre aberto e ainda não publicado. */
  exigirEditavel() {
    if (this.#publicado) throw regra('As notas deste trimestre já foram publicadas. Peça uma correcção ao director.');
    if (!this.#aberto) throw regra('O trimestre está fechado para lançamento.');
  }

  /**
   * Acesso mestre do director: lança e altera as notas de qualquer turma e disciplina da escola. Com o
   * trimestre aberto, como o professor; fechado ou já publicado, só com uma justificação (fica na auditoria).
   * O director de turma tem o mesmo acesso na sua turma, no dia do conselho de notas (`mestre`).
   */
  exigirLancavel(utilizador, justificacao, { mestre = utilizador.perfil === 'director' } = {}) {
    if (!mestre) return this.exigirEditavel();
    if ((this.#publicado || !this.#aberto) && !justificacao) {
      throw new RegraViolada(
        `O trimestre está ${this.#publicado ? 'publicado' : 'fechado'}: para alterar as notas, indique a justificação (mínimo de 10 caracteres).`,
        { codigo: 'JUSTIFICACAO' });
    }
  }

  exigirPublicavel() {
    if (this.#publicado) throw conflito('Este trimestre já foi publicado.');
  }
}

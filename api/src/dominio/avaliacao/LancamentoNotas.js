const CAMPOS_ESCALA = ['ac.0', 'ac.1', 'ac.2', 'ac.3', 'ac.4', 'npp', 'npt'];
const SEM_AC = Object.freeze([null, null, null, null, null]);

/**
 * Uma grelha de notas trimestrais pronta a gravar (RF24, RF25). Normaliza o que o professor enviou:
 *   · as 5 avaliações contínuas: um "ac" omitido conta como 5 vazias (como npp e npt omitidos);
 *   · no 3.º trimestre das classes de exame do ensino geral só há MAC: as provas não se guardam.
 */
export class LancamentoNotas {
  #itens;

  /**
   * @param {{ regime: import('./regimes.js').RegimeAvaliacao, trimestre: number,
   *           itens: { matricula: string, ac?: (number|null)[], npp?: number|null, npt?: number|null }[] }} dados
   */
  constructor({ regime, trimestre, itens }) {
    const semProvas = regime.soMac(trimestre);
    this.#itens = Object.freeze(itens.map((it) => Object.freeze({
      matricula: it.matricula,
      ac: Object.freeze([...(it.ac ?? SEM_AC)]),
      npp: semProvas ? null : it.npp ?? null,
      npt: semProvas ? null : it.npt ?? null,
    })));
    Object.freeze(this);
  }

  /** As linhas normalizadas, pela ordem recebida (é o que fica na auditoria). */
  get itens() { return this.#itens; }

  get matriculas() { return this.#itens.map((it) => it.matricula); }

  /** RN05: todas as notas dentro da escala da classe. */
  validarEscala(escala) {
    escala.validar(this.#itens.map((it) => ({ ...Object.fromEntries(it.ac.map((v, k) => [`ac.${k}`, v])), npp: it.npp, npt: it.npt })),
      CAMPOS_ESCALA);
  }

  /** Uma linha por matrícula: se a mesma vier repetida, fica a última (como quando se gravava linha a linha). */
  get linhas() { return [...new Map(this.#itens.map((it) => [it.matricula, it])).values()]; }

  /** As linhas em colunas, para gravar a grelha inteira numa só instrução. */
  colunas() {
    const linhas = this.linhas;
    const coluna = (f) => linhas.map(f);
    return {
      matriculas: coluna((it) => it.matricula),
      ac: [0, 1, 2, 3, 4].map((k) => coluna((it) => it.ac[k])),
      npp: coluna((it) => it.npp),
      npt: coluna((it) => it.npt),
    };
  }
}

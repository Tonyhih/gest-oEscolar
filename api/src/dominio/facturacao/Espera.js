const MAXIMO = 30 * 60; // meia hora: longe disto, um alarme das duas horas chegava tarde

/**
 * Quanto se espera antes de tentar outra vez, em segundos: cada vez o dobro, até meia hora. Se a AGT estiver em baixo, não
 * se insiste de segundo a segundo; se for só um soluço, volta-se depressa.
 */
export class Espera {
  #primeira;

  /** @param {number} primeira segundos */
  constructor(primeira) {
    if (!(primeira > 0)) throw new TypeError(`Espera inválida: ${primeira}`);
    this.#primeira = primeira;
    Object.freeze(this);
  }

  /** @param {number} vezes quantas já se tentou, a contar com esta */
  depoisDe(vezes) { return Math.min(MAXIMO, this.#primeira * 2 ** Math.min(20, Math.max(0, vezes - 1))); }

  /** Depois de falhar uma entrega. */
  static get entrega() { return ENTREGA; }
  /** Antes de perguntar o resultado: a AGT pede que não se pergunte logo. */
  static get consulta() { return CONSULTA; }
}

const ENTREGA = new Espera(5);
const CONSULTA = new Espera(10);

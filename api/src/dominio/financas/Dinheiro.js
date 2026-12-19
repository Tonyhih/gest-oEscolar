/**
 * Value Object de um valor em Kwanzas, guardado em cêntimos inteiros: as somas e as multas não têm erros
 * de vírgula flutuante (0,1 + 0,2). A base de dados guarda numeric(12,2); a API devolve números em Kz.
 */
export class Dinheiro {
  #centimos;

  constructor(centimos) {
    if (!Number.isInteger(centimos)) throw new TypeError(`Cêntimos inválidos: ${centimos}`);
    this.#centimos = centimos;
    Object.freeze(this);
  }

  static ZERO = new Dinheiro(0);
  /** De um valor em Kz (número ou o texto do numeric do PostgreSQL). */
  static kwanzas(valor) { return new Dinheiro(Math.round(Number(valor) * 100)); }
  static somar(lista) { return lista.reduce((s, d) => s.mais(d), Dinheiro.ZERO); }

  get centimos() { return this.#centimos; }
  /** O valor em Kz, para o JSON e para a base de dados. */
  get kwanzas() { return this.#centimos / 100; }
  get positivo() { return this.#centimos > 0; }

  mais(outro) { return new Dinheiro(this.#centimos + outro.centimos); }
  /** A percentagem deste valor, arredondada ao cêntimo. */
  percentagem(p) { return new Dinheiro(Math.round(this.#centimos * Number(p) / 100)); }
  igual(outro) { return outro instanceof Dinheiro && outro.centimos === this.#centimos; }
  toJSON() { return this.kwanzas; }
  toString() { return `${this.kwanzas} Kz`; }
}

import { Dinheiro } from '../partilhado/Dinheiro.js';

/**
 * Os totais de uma linha ou de um documento: líquido (sem imposto), imposto e total. O total é sempre a soma dos outros
 * dois, já arredondados, porque é assim que a AGT confere. Value Object imutável.
 */
export class TotaisFiscais {
  #liquido;
  #imposto;

  /** @param {{ liquido: Dinheiro, imposto: Dinheiro }} dados */
  constructor({ liquido, imposto }) {
    this.#liquido = liquido;
    this.#imposto = imposto;
    Object.freeze(this);
  }

  static ZERO = new TotaisFiscais({ liquido: Dinheiro.ZERO, imposto: Dinheiro.ZERO });
  /** @param {TotaisFiscais[]} lista */
  static somar(lista) { return lista.reduce((s, t) => s.mais(t), TotaisFiscais.ZERO); }

  get liquido() { return this.#liquido; }
  get imposto() { return this.#imposto; }
  get total() { return this.#liquido.mais(this.#imposto); }

  mais(outro) { return new TotaisFiscais({ liquido: this.#liquido.mais(outro.liquido), imposto: this.#imposto.mais(outro.imposto) }); }
  /** Com o sinal trocado: uma nota de crédito abate num recibo. */
  simetrico() { return new TotaisFiscais({ liquido: this.#liquido.vezes(-1), imposto: this.#imposto.vezes(-1) }); }
  toJSON() { return { liquido: this.#liquido, imposto: this.#imposto, total: this.total }; }
}

import { RegraViolada } from '../partilhado/erros.js';

const FORMATO = /^(\d{10}|\d{9}[A-Z]{2}\d{3})$/;

/**
 * O NIF de quem factura: 10 algarismos ou, num titular em nome individual, o número do B.I. (9 algarismos, 2 letras
 * e 3 algarismos). Value Object imutável. Só confirma a forma: se o NIF existe e é da escola, só a AGT o sabe.
 * O genérico 999999999 (comprador sem identificação) tem 9 algarismos e por isso não passa.
 */
export class Nif {
  #valor;

  /** @param {string} valor já normalizado; use Nif.de(texto) */
  constructor(valor) {
    if (!FORMATO.test(String(valor ?? ''))) {
      throw new RegraViolada('NIF inválido: são 10 algarismos ou, em nome individual, o número do B.I. (14 caracteres).');
    }
    this.#valor = valor;
    Object.freeze(this);
  }

  /** Aceita espaços, pontos, hífenes e minúsculas («5000 000 000»). */
  static de(texto) { return new Nif(String(texto ?? '').replace(/[\s.-]/g, '').toUpperCase()); }

  get valor() { return this.#valor; }
  toString() { return this.#valor; }
}

import { siglaDaProvincia } from '../angola.js';
import { RegraViolada } from '../partilhado/erros.js';

/**
 * Código de uma escola: a sigla da província e o número da escola nessa província (HLA-01, HLA-02…, HLA-100).
 * O número tem pelo menos 2 algarismos e passa a 3 depois de 99. Gera-se ao criar a escola e não muda depois,
 * mesmo que a província seja corrigida: os n.º de processo dos alunos começam pelo código da escola.
 * Value Object imutável; o número seguinte de cada província vem do repositório (contador na base de dados).
 */
export class CodigoEscola {
  #sigla;
  #numero;

  constructor(sigla, numero) {
    if (!/^[A-Z]{3}$/.test(String(sigla ?? ''))) throw new RegraViolada('Sigla da província inválida.');
    if (!Number.isInteger(numero) || numero < 1) throw new RegraViolada('Número da escola inválido.');
    this.#sigla = sigla;
    this.#numero = numero;
    Object.freeze(this);
  }

  /** Sigla da província de uma escola nova; lança um erro se a província não for uma das 21. */
  static siglaDe(provincia) {
    const sigla = siglaDaProvincia(provincia);
    if (!sigla) throw new RegraViolada('Escolha a província da lista.');
    return sigla;
  }

  /** O código da escola n.º «numero» da província («Huíla», 1 → HLA-01). */
  static de(provincia, numero) {
    return new CodigoEscola(CodigoEscola.siglaDe(provincia), numero);
  }

  get sigla() { return this.#sigla; }
  get numero() { return this.#numero; }
  get valor() { return `${this.#sigla}-${String(this.#numero).padStart(2, '0')}`; }
  toString() { return this.valor; }
}

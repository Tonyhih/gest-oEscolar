import { Dinheiro } from '../partilhado/Dinheiro.js';

const POR_CENTIMO = 100_000_000n; // guarda-se em 1/10 000 000 000 de kwanza, as dez casas que a AGT usa
const POR_MILIONESIMO = 10_000n;
const CEM_POR_CENTO = 10_000n; // as percentagens vêm em centésimos: 14% é 1400
const FORMATO = /^(\d{1,10})(?:\.(\d{1,10}))?$/;

/**
 * O preço de uma unidade sem IVA. Pode ter mais casas do que o dinheiro: um uniforme de 100 Kz com IVA custa 87,719298 Kz
 * sem ele. Guarda-se em inteiros, sem vírgula flutuante. Value Object imutável.
 */
export class PrecoUnitario {
  #valor;

  /** @param {bigint} valor use PrecoUnitario.de() ou PrecoUnitario.semIva() */
  constructor(valor) {
    if (typeof valor !== 'bigint') throw new TypeError(`Preço unitário inválido: ${valor}`);
    this.#valor = valor;
    Object.freeze(this);
  }

  /** De um valor em kwanzas sem IVA: Dinheiro, ou o texto do numeric do PostgreSQL. @param {PrecoUnitario|Dinheiro|string} preco */
  static de(preco) {
    if (preco instanceof PrecoUnitario) return preco;
    if (preco instanceof Dinheiro) return new PrecoUnitario(BigInt(preco.centimos) * POR_CENTIMO);
    const m = FORMATO.exec(String(preco));
    if (!m) throw new TypeError(`Preço unitário inválido: ${preco}`);
    return new PrecoUnitario(BigInt(m[1] + (m[2] ?? '').padEnd(10, '0')));
  }

  /**
   * O preço sem IVA de um preço que já o inclui, com seis casas. Numa linha de uma unidade, o líquido cortado e o imposto
   * arredondado para cima voltam a dar exactamente o preço com IVA. Com mais unidades podia falhar um cêntimo.
   * @param {Dinheiro} comIva
   * @param {number} taxaCentesimos 14% é 1400
   */
  static semIva(comIva, taxaCentesimos) {
    const milionesimos = (BigInt(comIva.centimos) * POR_CENTIMO * CEM_POR_CENTO) / ((CEM_POR_CENTO + BigInt(taxaCentesimos)) * POR_MILIONESIMO);
    return new PrecoUnitario(milionesimos * POR_MILIONESIMO);
  }

  get positivo() { return this.#valor > 0n; }
  maiorQue(outro) { return this.#valor > outro.#valor; }
  comDesconto(centesimos) { return new PrecoUnitario((this.#valor * (CEM_POR_CENTO - BigInt(centesimos))) / CEM_POR_CENTO); }

  /** O valor de várias unidades, cortado ao cêntimo. */
  vezes(quantidade) { return new Dinheiro(Number((this.#valor * BigInt(quantidade)) / POR_CENTIMO)); }

  /** O imposto de várias unidades, calculado antes do corte e arredondado para cima ao cêntimo. */
  impostoDe(quantidade, taxaCentesimos) {
    const divisor = POR_CENTIMO * CEM_POR_CENTO;
    return new Dinheiro(Number((this.#valor * BigInt(quantidade) * BigInt(taxaCentesimos) + divisor - 1n) / divisor));
  }

  /** O valor exacto em kwanzas, com duas a dez casas: «87.719298». */
  toString() {
    const t = String(this.#valor).padStart(11, '0');
    return `${t.slice(0, -10)}.${t.slice(-10).replace(/0{1,8}$/, '')}`;
  }
  toJSON() { return this.toString(); }
}

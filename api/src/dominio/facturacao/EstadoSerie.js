import { conflito } from '../partilhado/erros.js';

/**
 * Estados da série (padrão State), com os códigos da AGT: aberta (A) → em utilização (U), com o primeiro número →
 * fechada (F). Fechada é final. Uma série que nunca foi usada também se fecha, no fim do ano.
 */
export class EstadoSerie {
  /** @type {Map<string, EstadoSerie>} */
  static #estados = new Map();
  static de(valor) {
    const e = EstadoSerie.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de série desconhecido: ${valor}`);
    return e;
  }
  static registar(e) { EstadoSerie.#estados.set(e.valor, e); }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoSerie sem valor.'); }
  get fechada() { return false; }
  /** @returns {EstadoSerie} */
  usar() { return EstadoSerie.de('U'); }
  /** @returns {EstadoSerie} */
  fechar() { return EstadoSerie.de('F'); }
  toString() { return this.valor; }
}

class Aberta extends EstadoSerie { get valor() { return 'A'; } }
class EmUtilizacao extends EstadoSerie { get valor() { return 'U'; } }
class Fechada extends EstadoSerie {
  get valor() { return 'F'; }
  get fechada() { return true; }
  /** @returns {EstadoSerie} */
  usar() { throw conflito('A série está fechada.'); }
  /** @returns {EstadoSerie} */
  fechar() { throw conflito('A série já está fechada.'); }
}

for (const E of [Aberta, EmUtilizacao, Fechada]) EstadoSerie.registar(Object.freeze(new E()));

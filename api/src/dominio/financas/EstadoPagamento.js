import { conflito } from '../partilhado/erros.js';

/** Estados do pagamento (padrão State): válido → anulado (só o director, com motivo). Anulado é final. */
export class EstadoPagamento {
  static #estados = new Map();
  static de(valor) {
    const e = EstadoPagamento.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de pagamento desconhecido: ${valor}`);
    return e;
  }
  static registar(e) { EstadoPagamento.#estados.set(e.valor, e); }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoPagamento sem valor.'); }
  get valido() { return false; }
  anular() { throw conflito('O pagamento já está anulado.'); }
  toString() { return this.valor; }
}

class Valido extends EstadoPagamento {
  get valor() { return 'valido'; }
  get valido() { return true; }
  anular() { return EstadoPagamento.de('anulado'); }
}
class Anulado extends EstadoPagamento { get valor() { return 'anulado'; } }

for (const E of [Valido, Anulado]) EstadoPagamento.registar(Object.freeze(new E()));

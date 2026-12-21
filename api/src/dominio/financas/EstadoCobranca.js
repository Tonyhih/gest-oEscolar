import { conflito } from '../partilhado/erros.js';

/**
 * Estados da cobrança (padrão State): pendente → paga (pagamento) ou anulada (isenção, erro); paga →
 * pendente quando o pagamento é anulado. Anulada é final. A base de dados tem a mesma regra (migração 027).
 */
export class EstadoCobranca {
  static #estados = new Map();
  static de(valor) {
    const e = EstadoCobranca.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de cobrança desconhecido: ${valor}`);
    return e;
  }
  static registar(e) { EstadoCobranca.#estados.set(e.valor, e); }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoCobranca sem valor.'); }
  get pendente() { return false; }
  pagar(descricao) { throw conflito(`Já não está pendente: ${descricao}.`); }
  anular() { throw conflito('Só se anulam cobranças pendentes (anule primeiro o pagamento).'); }
  reabrir() { throw new TypeError(`Uma cobrança ${this.valor} não volta a pendente.`); }
  toString() { return this.valor; }
}

class Pendente extends EstadoCobranca {
  get valor() { return 'pendente'; }
  get pendente() { return true; }
  pagar() { return EstadoCobranca.de('paga'); }
  anular() { return EstadoCobranca.de('anulada'); }
}
class Paga extends EstadoCobranca {
  get valor() { return 'paga'; }
  reabrir() { return EstadoCobranca.de('pendente'); }
}
class Anulada extends EstadoCobranca { get valor() { return 'anulada'; } }

for (const E of [Pendente, Paga, Anulada]) EstadoCobranca.registar(Object.freeze(new E()));

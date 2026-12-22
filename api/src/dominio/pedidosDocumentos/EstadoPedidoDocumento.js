import { regra } from '../partilhado/erros.js';

/**
 * Estados de um pedido de documento (padrão State, Fase 4, F4.6): pendente → pronto → entregue, ou cancelado; um
 * pedido pronto pode voltar a pendente. Cada estado diz para onde pode ir; uma mudança que o estado não permite
 * lança o erro em vez de gravar um estado inválido. Entregue e cancelado são finais.
 */
export class EstadoPedidoDocumento {
  /** @type {Map<string, EstadoPedidoDocumento>} */
  static #estados = new Map();

  static de(valor) {
    const e = EstadoPedidoDocumento.#estados.get(valor);
    if (!e) throw new TypeError(`Estado de pedido de documento desconhecido: ${valor}`);
    return e;
  }

  static registar(estado) { EstadoPedidoDocumento.#estados.set(estado.valor, estado); return estado; }

  /** Os estados, pela ordem da fila. */
  static get valores() { return [...EstadoPedidoDocumento.#estados.keys()]; }

  /** @returns {string} */
  get valor() { throw new TypeError('Subclasse de EstadoPedidoDocumento sem valor.'); }
  /** Está na fila da secretaria (pendente ou pronto)? */
  get aberto() { return false; }

  /** @param {string} para @returns {never} */
  recusar(para) { throw regra(`Um pedido ${this.valor} não pode passar a ${para}.`); }
  /** @returns {EstadoPedidoDocumento} */
  marcarPronto() { return this.recusar('pronto'); }
  /** @returns {EstadoPedidoDocumento} */
  entregar() { return this.recusar('entregue'); }
  /** @returns {EstadoPedidoDocumento} */
  voltarAPendente() { return this.recusar('pendente'); }
  /** @returns {EstadoPedidoDocumento} */
  cancelar() { return this.recusar('cancelado'); }

  /**
   * A mudança pedida pela secretaria, pelo estado de destino.
   * @param {string} para
   * @returns {EstadoPedidoDocumento}
   */
  passarA(para) {
    switch (para) {
      case 'pronto': return this.marcarPronto();
      case 'entregue': return this.entregar();
      case 'pendente': return this.voltarAPendente();
      case 'cancelado': return this.cancelar();
      default: return this.recusar(para);
    }
  }

  toString() { return this.valor; }
}

class Pendente extends EstadoPedidoDocumento {
  get valor() { return 'pendente'; }
  get aberto() { return true; }
  marcarPronto() { return EstadoPedidoDocumento.de('pronto'); }
  cancelar() { return EstadoPedidoDocumento.de('cancelado'); }
}

class Pronto extends EstadoPedidoDocumento {
  get valor() { return 'pronto'; }
  get aberto() { return true; }
  entregar() { return EstadoPedidoDocumento.de('entregue'); }
  voltarAPendente() { return EstadoPedidoDocumento.de('pendente'); }
}

class Entregue extends EstadoPedidoDocumento { get valor() { return 'entregue'; } }
class Cancelado extends EstadoPedidoDocumento { get valor() { return 'cancelado'; } }

for (const E of [Pendente, Pronto, Entregue, Cancelado]) EstadoPedidoDocumento.registar(Object.freeze(new E()));

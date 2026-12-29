import { PagamentoAnulado, PagamentoRegistado } from '../../dominio/partilhado/eventos.js';

/**
 * Observador da facturação (RF122): deixa guardado, na transacção do pagamento, o pedido de factura ou de nota de crédito
 * para a PJ Facturação. Numa escola com o interruptor desligado só confirma isso e não faz mais nada.
 */
export class ObservadorFacturacao {
  #pedidos;

  /** @param {(cliente: any) => import('../facturacao/PedidosDoPagamento.js').PedidosDoPagamento} pedidos */
  constructor(pedidos) {
    if (typeof pedidos !== 'function') throw new TypeError('O observador da facturação precisa dos pedidos (cliente => PedidosDoPagamento).');
    this.#pedidos = pedidos;
  }

  /** @param {import('../../dominio/partilhado/eventos.js').PublicadorEventos} publicador */
  subscreverEm(publicador) {
    return publicador
      .subscrever(PagamentoRegistado, (evento, { cliente }) => this.#pedidos(cliente).registado(evento.escolaId, evento.dados.pagamentoId))
      .subscrever(PagamentoAnulado, (evento, { cliente }) => this.#pedidos(cliente).anulado(evento.escolaId, evento.dados.pagamentoId, evento.dados.motivo));
  }
}

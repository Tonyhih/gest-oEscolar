/** Códigos que só dizem respeito a este pedido. Tudo o resto que não seja 400, 404, 409 ou 422 é da ligação ou do serviço. */
const DO_PEDIDO = new Set([400, 404, 409, 422]);

/** A PJ Facturação não respondeu ou recusou. A mensagem é para a escola ler. */
export class FalhaDaFacturacao extends Error {
  /** @param {string} mensagem @param {{ estado?: number|null, codigo?: string }} [resposta] estado: null se não chegou a responder */
  constructor(mensagem, { estado = null, codigo = 'SEM_RESPOSTA' } = {}) {
    super(mensagem);
    this.name = 'FalhaDaFacturacao';
    this.estado = estado;
    this.codigo = codigo;
  }

  /** Recusou este pedido, e os outros podem passar. */
  get doPedido() { return this.estado !== null && DO_PEDIDO.has(this.estado); }

  /** Desligaram a escola do lado de lá. */
  get desligada() { return this.codigo === 'LIGACAO_DESLIGADA'; }
}

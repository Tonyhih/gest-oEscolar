/** Os documentos que facturam; o outro (NC) corrige-os. */
const FACTURAS = ['FR', 'FA'];
/** Onde a AGT ainda não disse nada: uma nota de crédito tem de esperar. */
const POR_DECIDIR = ['por_enviar', 'enviado', 'parado'];

export const ehFactura = (d) => FACTURAS.includes(d.tipo);
export const porDecidir = (d) => POR_DECIDIR.includes(d.estado);
/** Se ainda vale: nem recusado pela AGT nem anulado por uma nota de crédito. */
export const vale = (d) => !['recusado', 'anulado'].includes(d.estado);

/** Uma factura só passa a anulada quando a AGT valida a nota de crédito, mas a nota já se entregou: aqui já está corrigida. */
const corrigida = (d, documentos) => documentos.some((n) => n.tipo === 'NC' && n.factura === d.id && vale(n));

/** @returns {string} */
function estado({ anulado, espera, documentos }) {
  if (anulado) return espera || documentos.some((d) => ehFactura(d) && vale(d) && !corrigida(d, documentos)) ? 'por_anular' : 'anulado';
  if (documentos.some((d) => ehFactura(d) && vale(d))) return 'facturado';
  return espera || !documentos.length ? 'a_espera' : 'recusado';
}

/**
 * Em que ponto está a factura de um pagamento, para o recibo, a ficha e o portal.
 *   a_espera    ainda não há resposta da PJ Facturação (ou falta alguém resolver alguma coisa: falha)
 *   facturado   há pelo menos uma factura que vale
 *   recusado    a AGT recusou a factura e ainda não há outra no lugar dela
 *   por_anular  o pagamento anulou-se e falta a nota de crédito
 *   anulado     o pagamento anulou-se e já não há factura que valha
 */
export const SituacaoDaFactura = {
  /**
   * @param {{ anulado: boolean, pedidos: { tipo: string, estado: string, falha: string|null }[], documentos: { id: string, numero: string, tipo: string, estado: string, factura?: string|null }[] }} pagamento factura: a que uma nota de crédito corrige
   * @returns {{ estado: string, falha: string|null, documentos: { id: string, numero: string, tipo: string, estado: string }[] } | null} null: não passou pela PJ Facturação
   */
  de({ anulado, pedidos, documentos }) {
    if (!pedidos.length && !documentos.length) return null;
    const espera = pedidos.find((p) => p.estado === 'por_enviar') ?? null;
    return { estado: estado({ anulado, espera, documentos }), falha: espera?.falha ?? null,
      documentos: documentos.map(({ id, numero, tipo, estado }) => ({ id, numero, tipo, estado })) };
  },

  /** O que o encarregado vê: as facturas, sem as dificuldades da escola. */
  paraFora(situacao) { return situacao && { estado: situacao.estado, documentos: situacao.documentos.filter((d) => d.estado !== 'recusado') }; },
};

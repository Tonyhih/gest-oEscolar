// Recibo provisório de um pagamento registado sem internet: feito no telemóvel com o que lá está (o pagamento na
// fila e as cobranças da ficha guardada), para entregar logo a quem pagou. Não tem número de recibo: o número
// definitivo é dado pelo servidor quando o pagamento for enviado, e o recibo em PDF fica então na ficha do aluno.

/** O código do recibo provisório: as 8 primeiras letras da chave de envio, para o encontrar mais tarde. */
export const codigoProvisorio = (chave) => `P-${String(chave ?? '').replace(/-/g, '').slice(0, 8).toUpperCase()}`;

/**
 * Os dados do recibo provisório.
 * @param {{ id: string, corpo: { cobrancas: string[], metodo: string, referencia?: string, dataPagamento: string }, criadoEm: number }} item
 *   o pagamento na fila
 * @param {Array<{ id: string, descricao: string, valor: number, multaPrevista?: number, vencimento?: string }>} cobrancas
 *   as cobranças da ficha guardada
 * O último argumento traz os nomes e se a escola factura pelo PJschool: aí o recibo diz que não serve de factura.
 */
export function dadosReciboProvisorio(item, cobrancas, { escola = '', aluno = '', numeroProcesso = '', operador = '', naoServeDeFactura = false } = {}) {
  const corpo = item?.corpo ?? {};
  const data = corpo.dataPagamento ?? new Date(item?.criadoEm ?? Date.now()).toISOString().slice(0, 10);
  const porId = new Map((cobrancas ?? []).map((c) => [c.id, c]));
  const itens = (corpo.cobrancas ?? []).map((id) => {
    const c = porId.get(id);
    if (!c) return { descricao: 'Cobrança (sem dados neste telemóvel)', valor: null, multa: 0 };
    const multa = c.vencimento && data > c.vencimento ? Number(c.multaPrevista ?? 0) : 0;
    return { descricao: c.descricao, valor: Number(c.valor ?? 0), multa };
  });
  const conhecido = itens.every((i) => i.valor !== null);
  return {
    codigo: codigoProvisorio(item?.id),
    escola, aluno, numeroProcesso, operador, naoServeDeFactura,
    data, metodo: corpo.metodo ?? '', referencia: corpo.referencia ?? '',
    registadoEm: item?.criadoEm ?? Date.now(),
    itens,
    total: conhecido ? itens.reduce((s, i) => s + i.valor + i.multa, 0) : null,
  };
}

/** As cobranças que já estão num pagamento por enviar (para não as pagar duas vezes). */
export function cobrancasPorEnviar(itensDaFila) {
  return new Set(itensDaFila.filter((i) => i.estado !== 'erro').flatMap((i) => i.corpo?.cobrancas ?? []));
}

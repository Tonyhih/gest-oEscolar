import { Dinheiro } from '../partilhado/Dinheiro.js';

/** Como se pagou, nas palavras da PJ Facturação. Um depósito não tem lá nome próprio. */
const MEIOS = { numerario: 'numerario', multicaixa: 'multicaixa', transferencia: 'transferencia' };
/** O motivo que cabe numa nota de crédito. */
const MOTIVO_MAXIMO = 46;
const kz = (valor) => (Dinheiro.kwanzas(valor).centimos / 100).toFixed(2);

/**
 * O que se pede à PJ Facturação por um pagamento. Faz-se uma vez, quando o pagamento se regista, e guarda-se: repetir o
 * pedido é repetir o mesmo código com o mesmo conteúdo, e por isso nunca sai outra factura.
 *
 * Não leva o IVA, que se escolhe na PJ Facturação, rubrica a rubrica, nem o nome ou a turma do aluno.
 */
export const PedidoDeFactura = {
  codigo: (pagamentoId) => `pagamento:${pagamentoId}`,

  /** O pagamento a que pertence um código, ou null se não for de um pagamento. */
  pagamentoDoCodigo: (codigo) => /^pagamento:([0-9a-f-]{36})$/.exec(codigo ?? '')?.[1] ?? null,

  codigoDaAnulacao: (documentoId) => `anular:${documentoId}`,

  /** O código de uma rubrica: curto, porque aparece na factura, e sempre o mesmo ainda que ela mude de nome. */
  codigoDaRubrica: (rubricaId) => `R-${rubricaId.replaceAll('-', '').slice(0, 12).toUpperCase()}`,

  /** @param {{ id: string, nome: string }[]} rubricas */
  rubricas: (rubricas) => rubricas.map((r) => ({ codigo: PedidoDeFactura.codigoDaRubrica(r.id), nome: r.nome.trim().slice(0, 150) })),

  /**
   * @param {{ metodo: string, data: string, itens: { rubricaId: string, mes: string|null, valor: number|string, multa: number|string }[],
   *   cliente: { nome: string, morada: string|null }, registadoPor: string, agora: Date, hoje: string }} pagamento
   *   data e hoje: AAAA-MM-DD, em Angola; mes: o 1.º dia do mês da propina
   */
  conteudo({ metodo, data, itens, cliente, registadoPor, agora, hoje }) {
    const linhas = itens.flatMap(({ rubricaId, mes, valor, multa }) => {
      const base = { rubrica: PedidoDeFactura.codigoDaRubrica(rubricaId), quantidade: '1.000', mes: mes ? String(mes).slice(0, 7) : null };
      return [{ ...base, precoComIva: kz(valor), multa: false },
        ...(Dinheiro.kwanzas(multa).positivo ? [{ ...base, precoComIva: kz(multa), multa: true }] : [])];
    });
    return {
      // De um dia que já passou só se sabe a data: vai ao meio-dia, que é o mesmo dia em qualquer fuso
      pagoEm: data >= hoje ? agora.toISOString() : `${data}T11:00:00.000Z`,
      registadoPor: registadoPor.trim().slice(0, 80) || null,
      cliente: { nome: cliente.nome.trim().slice(0, 200), morada: cliente.morada?.trim().slice(0, 300) || null, nif: null },
      linhas,
      pagamentos: [{ meio: MEIOS[metodo] ?? 'outro', valor: kz(linhas.reduce((s, l) => s + Math.round(Number(l.precoComIva) * 100), 0) / 100) }],
    };
  },

  /** O motivo da anulação, no que cabe na nota de crédito. */
  motivo(texto) {
    const limpo = (texto ?? '').replace(/\s+/g, ' ').trim() || 'Pagamento anulado';
    return limpo.length <= MOTIVO_MAXIMO ? limpo : `${limpo.slice(0, MOTIVO_MAXIMO - 1).trimEnd()}…`;
  },
};

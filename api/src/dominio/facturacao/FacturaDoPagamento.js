import { regra } from '../partilhado/erros.js';
import { provinciaOficial } from '../angola.js';
import { LinhaFiscal } from './LinhaFiscal.js';

/**
 * O que um pagamento leva à factura-recibo: uma linha por cobrança paga, pela ordem de vencimento, e o total igual ao que
 * se recebeu.
 *
 * Dois casos esperam a resposta do contabilista e ficam sem factura (decisão de 26 dez 2026): a multa por atraso, porque
 * falta saber que IVA leva, e um mês pago antes de começar, porque a factura de adiantamento está por decidir. Basta uma
 * cobrança assim para o pagamento inteiro ficar por facturar: uma factura errada não se apaga. O IVA em Cabinda, que tem
 * taxas próprias, é recusado.
 */
export class FacturaDoPagamento {
  /**
   * Porque é que o pagamento não se pode facturar já: 'multa', 'adiantado', os dois ou nenhum (lista vazia).
   * @param {import('../financas/Pagamento.js').Pagamento} pagamento
   * @param {{ mes_referencia: string|null }[]} rubricas
   * @returns {string[]}
   */
  static motivosSemFactura(pagamento, rubricas) {
    const motivos = [];
    if (pagamento.itens.some((i) => i.multa.positivo)) motivos.push('multa');
    if (rubricas.some((r) => r.mes_referencia && r.mes_referencia > pagamento.data)) motivos.push('adiantado');
    return motivos;
  }

  /**
   * @param {import('../financas/Pagamento.js').Pagamento} pagamento já verificado, com os itens
   * @param {{ cobranca_id: string, mes_referencia: string|null, id: string, nome: string, tipo_operacao: string|null, tratamento_iva: string|null }[]} rubricas
   *   a rubrica de cada cobrança do pagamento
   * @param {{ regimeIva: string, provincia: string }} escola
   * @returns {LinhaFiscal[]}
   */
  static linhas(pagamento, rubricas, { regimeIva, provincia }) {
    const motivos = FacturaDoPagamento.motivosSemFactura(pagamento, rubricas);
    if (motivos.length) throw new TypeError(`Este pagamento não se pode facturar: ${motivos.join(', ')}.`);
    const daCobranca = new Map(rubricas.map((r) => [r.cobranca_id, r]));
    const itens = [...pagamento.itens].sort((a, b) => a.cobranca.vencimento.localeCompare(b.cobranca.vencimento)
      || a.cobranca.descricao.localeCompare(b.cobranca.descricao, 'pt'));
    return itens.map(({ cobranca, valor }) => {
      const linha = LinhaFiscal.daRubrica(daCobranca.get(cobranca.id), { regimeIva, preco: valor, descricao: cobranca.descricao, cobrancaId: cobranca.id,
        dataServico: pagamento.data });
      if (linha.imposto.taxa && provinciaOficial(provincia) === 'Cabinda') {
        throw regra(`«${cobranca.descricao}» leva IVA, e o PJschool ainda não tem as taxas de Cabinda.`);
      }
      return linha;
    });
  }

  /** A factura-recibo tem de dar o que se recebeu, ao cêntimo. @param {import('../financas/Pagamento.js').Pagamento} pagamento @param {import('./DocumentoFiscal.js').DocumentoFiscal} factura */
  static conferir(pagamento, factura) {
    if (!factura.totais.total.igual(pagamento.total)) throw new Error(`A factura dá ${factura.totais.total} e o pagamento ${pagamento.total}.`);
    return factura;
  }
}

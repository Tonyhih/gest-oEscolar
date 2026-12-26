import { regra } from '../partilhado/erros.js';
import { provinciaOficial } from '../angola.js';
import { LinhaFiscal } from './LinhaFiscal.js';

/**
 * O que um pagamento leva à factura-recibo: uma linha por cobrança paga, pela ordem de vencimento, e o total igual ao que
 * se recebeu.
 *
 * Três casos esperam uma decisão ou a confirmação do contabilista e são recusados: uma factura errada não se apaga, e um
 * pagamento recusado regista-se depois. São a multa por atraso (falta saber que IVA leva), um mês pago antes de começar (a
 * factura de adiantamento está por decidir) e o IVA em Cabinda (tem taxas próprias).
 */
export class FacturaDoPagamento {
  /**
   * @param {import('../financas/Pagamento.js').Pagamento} pagamento já verificado, com os itens
   * @param {{ cobranca_id: string, mes_referencia: string|null, id: string, nome: string, tipo_operacao: string|null, tratamento_iva: string|null }[]} rubricas
   *   a rubrica de cada cobrança do pagamento
   * @param {{ regimeIva: string, provincia: string }} escola
   * @returns {LinhaFiscal[]}
   */
  static linhas(pagamento, rubricas, { regimeIva, provincia }) {
    const daCobranca = new Map(rubricas.map((r) => [r.cobranca_id, r]));
    const itens = [...pagamento.itens].sort((a, b) => a.cobranca.vencimento.localeCompare(b.cobranca.vencimento)
      || a.cobranca.descricao.localeCompare(b.cobranca.descricao, 'pt'));
    return itens.map(({ cobranca, valor, multa }) => {
      const rubrica = daCobranca.get(cobranca.id);
      if (multa.positivo) {
        throw regra(`«${cobranca.descricao}» tem multa por atraso, que ainda não se pode facturar: falta confirmar o IVA da multa.`);
      }
      if (rubrica.mes_referencia && String(rubrica.mes_referencia).slice(0, 10) > pagamento.data) {
        throw regra(`«${cobranca.descricao}» é de um mês que ainda não começou: falta decidir que factura leva um pagamento adiantado.`);
      }
      const linha = LinhaFiscal.daRubrica(rubrica, { regimeIva, preco: valor, descricao: cobranca.descricao, cobrancaId: cobranca.id,
        dataServico: pagamento.data });
      if (linha.imposto.taxa && provinciaOficial(provincia) === 'Cabinda') {
        throw regra(`«${cobranca.descricao}» leva IVA, e o PJschool ainda não tem as taxas de Cabinda.`);
      }
      return linha;
    });
  }
}

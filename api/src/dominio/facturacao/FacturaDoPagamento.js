import { provinciaOficial } from '../angola.js';
import { LinhaFiscal } from './LinhaFiscal.js';
import { TotaisFiscais } from './TotaisFiscais.js';

/**
 * As facturas de um pagamento, com o total igual ao que se recebeu. Cada cobrança paga é uma linha, pela ordem de vencimento, e a
 * multa por atraso é outra logo a seguir.
 *
 * O que já se prestou sai numa factura-recibo (FR). Os meses que ainda não começaram saem numa factura de adiantamento (FA), se
 * for essa a regra da escola (RegrasFiscais). Uma factura que já existia em papel regista-se numa só, porque o papel é um só.
 */
export class FacturaDoPagamento {
  /**
   * @param {import('../financas/Pagamento.js').Pagamento} pagamento já verificado, com os itens
   * @param {{ cobranca_id: string, mes_referencia: string|null, id: string, nome: string, tipo_operacao: string|null, tratamento_iva: string|null }[]} rubricas
   *   a rubrica de cada cobrança do pagamento
   * @param {{ fiscais: import('./DadosFiscais.js').DadosFiscais, provincia: string, hoje: string, umaSo?: boolean }} escola
   *   hoje: o dia em que se emite (aaaa-mm-dd); umaSo: tudo na factura-recibo
   * @returns {{ tipo: string, linhas: LinhaFiscal[] }[]} a factura-recibo primeiro
   */
  static dividir(pagamento, rubricas, { fiscais, provincia, hoje, umaSo = false }) {
    const daCobranca = new Map(rubricas.map((r) => [r.cobranca_id, r]));
    const itens = [...pagamento.itens].sort((a, b) => a.cobranca.vencimento.localeCompare(b.cobranca.vencimento)
      || a.cobranca.descricao.localeCompare(b.cobranca.descricao, 'pt'));
    const facturas = { FR: [], FA: [] };
    for (const { cobranca, valor, multa } of itens) {
      const rubrica = daCobranca.get(cobranca.id);
      const adiantado = !umaSo && fiscais.regras.facturaDeAdiantamento && rubrica.mes_referencia !== null && rubrica.mes_referencia > hoje;
      const linha = (preco, descricao, eMulta = false) => LinhaFiscal.daRubrica(rubrica, { ...FacturaDoPagamento.#iva(fiscais, provincia), preco, descricao, multa: eMulta,
        cobrancaId: cobranca.id, dataServico: pagamento.data });
      facturas[adiantado ? 'FA' : 'FR'].push(linha(valor, cobranca.descricao));
      if (multa.positivo) facturas.FR.push(linha(multa, `Multa por atraso: ${cobranca.descricao}`.slice(0, 200), true));
    }
    return Object.entries(facturas).filter(([, linhas]) => linhas.length).map(([tipo, linhas]) => ({ tipo, linhas }));
  }

  /**
   * As mesmas linhas, com o tipo de operação e o IVA que as rubricas têm hoje: a rejeição da AGT pode ter sido por eles.
   * @param {import('./DocumentoFiscal.js').DocumentoFiscal} antiga @param {any[]} rubricas as das cobranças dela
   * @param {{ fiscais: import('./DadosFiscais.js').DadosFiscais, provincia: string }} escola
   */
  static refazer(antiga, rubricas, { fiscais, provincia }) {
    const daCobranca = new Map(rubricas.map((r) => [r.cobranca_id, r]));
    return antiga.linhas.map((l) => LinhaFiscal.daRubrica(daCobranca.get(l.cobrancaId), { ...FacturaDoPagamento.#iva(fiscais, provincia), preco: l.totais.total,
      descricao: l.descricao, multa: l.multa, cobrancaId: l.cobrancaId, dataServico: l.dataServico }));
  }

  static #iva({ regimeIva, regras }, provincia) { return { regimeIva, regras, cabinda: provinciaOficial(provincia) === 'Cabinda' }; }

  /**
   * As facturas têm de dar o que se recebeu, ao cêntimo.
   * @param {{ linhas: LinhaFiscal[] }[]} facturas @param {import('../partilhado/Dinheiro.js').Dinheiro} total
   */
  static conferir(facturas, total) {
    const somado = TotaisFiscais.somar(facturas.flatMap((f) => f.linhas).map((l) => l.totais)).total;
    if (!somado.igual(total)) throw new Error(`As facturas dão ${somado} e recebeu-se ${total}.`);
  }
}

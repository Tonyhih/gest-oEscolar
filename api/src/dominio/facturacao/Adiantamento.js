import { nomeMes } from '../financas/RelatorioFinanceiro.js';

/**
 * Os meses que uma factura de adiantamento (FA) ainda tem por facturar. Quando cada mês começa sai a factura-recibo dele, e uma
 * nota de crédito abate-o na de adiantamento: os dois saem sempre juntos, pelo mesmo valor e com o mesmo IVA. O que entretanto
 * se tiver devolvido já não se factura.
 */
export class Adiantamento {
  #factura;
  #notas;
  #mesDaLinha;
  #facturados;

  /**
   * @param {{ factura: import('./DocumentoFiscal.js').DocumentoFiscal, notas: import('./DocumentoFiscal.js').DocumentoFiscal[], meses: Map<string, string>,
   *   facturados?: string[] }} dados
   *   notas: as notas de crédito da factura que contam; meses: de cada cobrança dela, o primeiro dia do mês (aaaa-mm-01); facturados: os
   *   que já tiveram factura, mesmo que a AGT a tenha rejeitado, a ela ou à nota: essas substituem-se, não se emitem outra vez
   */
  constructor({ factura, notas, meses, facturados = [] }) {
    this.#factura = factura;
    this.#notas = notas;
    this.#facturados = facturados;
    this.#mesDaLinha = factura.linhas.map((l) => {
      const mes = meses.get(l.cobrancaId);
      if (!mes) throw new TypeError(`A linha «${l.descricao}» da ${factura.numero} não diz de que mês é.`);
      return mes;
    });
    Object.freeze(this);
  }

  /** Os que já começaram e ainda não têm factura, por ordem. @param {string} hoje aaaa-mm-dd @returns {string[]} */
  porFacturar(hoje) {
    return [...new Set(this.#factura.resto(this.#notas).map(({ ordem }) => this.#mesDaLinha[ordem - 1]))]
      .filter((mes) => mes <= hoje && !this.#facturados.includes(mes)).sort();
  }

  /**
   * As linhas da factura-recibo de um mês e as partes da nota de crédito que o abate.
   * @param {string} mes
   * @returns {{ linhas: import('./LinhaFiscal.js').LinhaFiscal[], partes: { ordem: number, preco?: any }[], motivo: string }}
   */
  doMes(mes) {
    const partes = this.#factura.resto(this.#notas).filter(({ ordem }) => this.#mesDaLinha[ordem - 1] === mes);
    return { partes, linhas: partes.map(({ ordem, preco = null }) => this.#factura.linhas[ordem - 1].doAdiantamento({ preco, dataServico: mes })),
      motivo: `Regularização do adiantamento, ${nomeMes(mes.slice(0, 7)).replace(' de ', ' ')}` };
  }
}

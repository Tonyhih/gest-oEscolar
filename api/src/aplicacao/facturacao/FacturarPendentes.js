import { conflito } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** O que o director factura depois do pagamento. As regras estão nas FacturacaoDosPagamentos e na RegularizacaoDeAdiantamentos. */
class FacturarPendente extends CasoDeUsoFacturacao {
  /** @param {any} dependencias mais pagamentos: FacturacaoDosPagamentos; adiantamentos: RegularizacaoDeAdiantamentos */
  constructor({ pagamentos, adiantamentos, ...deps }) {
    super(deps);
    Object.assign(this, { pagamentos, adiantamentos });
  }

  naTransaccao(u, fn) {
    return this.repositorio.emTransaccao(async (uow, eventos, { cliente }) => {
      await this.exigirLigada(uow, u.escolaId);
      return fn(cliente, eventos);
    });
  }
}

/** A factura de um pagamento que se registou com a emissão parada. */
export class FacturarPagamento extends FacturarPendente {
  /** @param {any} u @param {{ pagamentoId: string, estabelecimentoId?: string }} pedido @returns {Promise<{ facturas: string[] }>} */
  async executar(u, pedido) {
    return { facturas: await this.naTransaccao(u, (cliente, eventos) => this.pagamentos.facturarDepois(cliente, eventos, u, pedido)) };
  }
}

/** As facturas dos meses de um adiantamento que já começaram, sem esperar pelo enviador. */
export class FacturarMesesAdiantados extends FacturarPendente {
  /** @param {any} u @param {string} facturaId a de adiantamento */
  async executar(u, facturaId) {
    const meses = await this.naTransaccao(u, (cliente, eventos) => this.adiantamentos.executar(cliente, eventos, u, facturaId));
    if (!meses.length) throw conflito('Não há nenhum mês desta factura de adiantamento por facturar.');
    return { meses };
  }
}

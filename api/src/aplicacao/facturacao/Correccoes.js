import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** O que o director corrige: as regras estão na CorreccaoDeDocumentos, que também serve a anulação dos pagamentos. */
class Correccao extends CasoDeUsoFacturacao {
  /** @param {any} dependencias mais correccao: CorreccaoDeDocumentos */
  constructor({ correccao, ...deps }) {
    super(deps);
    this.correccao = correccao;
  }

  naTransaccao(u, fn) {
    return this.repositorio.emTransaccao(async (uow, eventos, { cliente }) => {
      await this.exigirLigada(uow, u.escolaId);
      return fn(cliente, eventos);
    });
  }
}

/** Uma nota de crédito que devolve parte de uma factura. A que a anula toda sai quando se anula o pagamento (financas/Anulacoes.js). */
export class PassarNotaDeCredito extends Correccao {
  /** @param {any} u @param {{ facturaId: string, motivo: string, linhas: { ordem: number, valor: number }[] }} pedido */
  executar(u, pedido) { return this.naTransaccao(u, (cliente, eventos) => this.correccao.rectificar(cliente, eventos, u, pedido)); }
}

/** Outro documento, com outro número, no lugar de um que a AGT rejeitou. */
export class SubstituirDocumento extends Correccao {
  /** @param {any} u @param {{ documentoId: string, nif?: string|null, motivo?: string }} pedido */
  executar(u, pedido) { return this.naTransaccao(u, (cliente, eventos) => this.correccao.substituir(cliente, eventos, u, pedido)); }
}

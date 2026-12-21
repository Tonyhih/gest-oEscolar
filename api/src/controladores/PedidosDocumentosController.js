import { casosDeUsoPedidosDocumentos } from '../aplicacao/pedidosDocumentos/index.js';

/** Controller dos pedidos de documentos (Fase 3): lê o pedido validado e responde com o mesmo JSON de antes. */
export class PedidosDocumentosController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoPedidosDocumentos }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoPedidosDocumentos } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u, d) => c.listar.executar(u, d.query));
  criar = this.#acao((c, u, d) => c.criar.executar(u, d.body), 201);
  mudarEstado = this.#acao((c, u, d) => c.mudarEstado.executar(u, d.params.id, d.body));
}

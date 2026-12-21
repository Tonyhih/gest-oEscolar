import { casosDeUsoEstagios } from '../aplicacao/estagios/index.js';

/** Controller dos estágios e do TFC (Fase 3): lê o pedido validado e responde com o mesmo JSON de antes. */
export class EstagiosController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoEstagios }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoEstagios } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u, d) => c.listar.executar(u, d.query));
  criar = this.#acao((c, u, d) => c.criar.executar(u, d.body), 201);
  actualizar = this.#acao((c, u, d) => c.actualizar.executar(u, d.params.id, d.body));
  tfc = this.#acao((c, u, d) => c.tfc.executar(u, d.params.id, d.body));
}

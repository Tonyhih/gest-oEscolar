import { casosDeUsoUtilizadores } from '../aplicacao/utilizadores/index.js';

/**
 * Controller da equipa da escola (Fase 3): lê o pedido validado, chama o caso de uso e responde com o mesmo
 * JSON ou PDF de antes. Sem regras nem SQL (responsabilidade única).
 */
export class UtilizadoresController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoUtilizadores }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoUtilizadores } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u, d) => c.listar.executar(u, d.query));
  criar = this.#acao((c, u, d) => c.criar.executar(u, d.body), 201);
  importar = this.#acao((c, u, d) => c.importar.executar(u, d.body.linhas), 201);
  actualizar = this.#acao((c, u, d) => c.actualizar.executar(u, d.params.id, d.body));
  reporPalavraPasse = this.#acao((c, u, d) => c.reporPalavraPasse.executar(u, d.params.id));

  credenciaisPdf = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf').attachment('lista-de-acessos.pdf').send(await this.#casos(req.bd).credenciaisPdf.executar(req.utilizador));
  };
}

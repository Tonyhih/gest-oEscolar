import { casosDeUsoComunicados } from '../aplicacao/comunicados/index.js';

/**
 * Controller dos comunicados livres: lê o pedido validado, chama o caso de uso e responde. Sem regras nem SQL
 * (responsabilidade única), espelhando o AvisosController.
 */
export class ComunicadosController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoComunicados }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoComunicados } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u) => c.listar.executar(u));
  criar = this.#acao((c, u, d) => c.criar.executar(u, d.body), 201);
  obter = this.#acao((c, u, d) => c.obter.executar(u, d.params.id));
  editar = this.#acao((c, u, d) => c.editar.executar(u, d.params.id, d.body));
  publicar = this.#acao((c, u, d) => c.publicar.executar(u, d.params.id));
  arquivar = this.#acao((c, u, d) => c.arquivar.executar(u, d.params.id));
  leituras = this.#acao((c, u, d) => c.leituras.executar(u, d.params.id));
  doPortal = this.#acao((c, u) => c.doPortal.executar(u));
  marcarLidos = this.#acao((c, u, d) => c.marcarLidos.executar(u, d.body));
}

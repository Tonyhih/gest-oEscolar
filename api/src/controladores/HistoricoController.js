import { casosDeUsoHistorico } from '../aplicacao/historico/index.js';

/** Controller do histórico escolar (Fase 3): lê o pedido validado e responde com o mesmo JSON de antes. */
export class HistoricoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoHistorico }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoHistorico } = {}) {
    this.#casos = casosDeUso;
  }

  listar = async (req, res) => {
    res.json(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.params.id));
  };

  definir = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).definir.executar(req.utilizador, params.id, params.classe, body));
  };
}

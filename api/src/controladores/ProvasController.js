import { casosDeUsoProvas } from '../aplicacao/provas/index.js';

/** Controller das datas das provas (Fase 3): lê o pedido validado e responde com o mesmo JSON de antes. */
export class ProvasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoProvas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoProvas } = {}) {
    this.#casos = casosDeUso;
  }

  obter = async (req, res) => {
    const { params, query } = req.dados;
    res.json(await this.#casos(req.bd).obter.executar(req.utilizador, params.id, params.disciplinaId, query.trimestre));
  };

  definir = async (req, res) => {
    const { params, query, body } = req.dados;
    res.json(await this.#casos(req.bd).definir.executar(req.utilizador, params.id, params.disciplinaId, query.trimestre, body));
  };
}

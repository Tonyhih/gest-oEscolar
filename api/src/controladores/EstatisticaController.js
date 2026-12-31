import { casosDeUsoEstatistica } from '../aplicacao/estatistica/index.js';

/** Controller da estatística anónima dos aparelhos: só HTTP. */
export class EstatisticaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoEstatistica }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoEstatistica } = {}) {
    this.#casos = casosDeUso;
  }

  /** Entrada pública: conta o aparelho e não devolve nada. */
  contar = async (req, res) => {
    await this.#casos(req.bd).contar.executar(req.dados.body);
    res.status(204).end();
  };

  resumo = async (req, res) => { res.json(await this.#casos(req.bd).resumo.executar(req.dados.query)); };
}

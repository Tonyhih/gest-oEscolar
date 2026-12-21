import { casosDeUsoPainel } from '../aplicacao/painel/index.js';

/** Controller do painel do director (Fase 3): só HTTP; responde com o mesmo JSON de antes. */
export class PainelController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoPainel }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoPainel } = {}) {
    this.#casos = casosDeUso;
  }

  obter = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador, req.dados.query)); };
}

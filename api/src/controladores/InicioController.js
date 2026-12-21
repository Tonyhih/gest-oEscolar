import { casosDeUsoInicio } from '../aplicacao/inicio/index.js';

/** Controller do início da escola (Fase 3): só HTTP; responde com o mesmo JSON de antes. */
export class InicioController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoInicio }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoInicio } = {}) {
    this.#casos = casosDeUso;
  }

  daEscola = async (req, res) => { res.json(await this.#casos(req.bd).daEscola.executar(req.utilizador)); };
}

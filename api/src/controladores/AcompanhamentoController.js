import { casosDeUsoAcompanhamento } from '../aplicacao/acompanhamento/index.js';

/** Controller do acompanhamento pedagógico (Fase 3): o mesmo JSON e o mesmo PDF de antes, sem regras nem SQL. */
export class AcompanhamentoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoAcompanhamento }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoAcompanhamento } = {}) {
    this.#casos = casosDeUso;
  }

  obter = async (req, res) => {
    res.json(await this.#casos(req.bd).obter.executar(req.utilizador, req.dados.query));
  };

  aproveitamentoPdf = async (req, res) => {
    const b = await this.#casos(req.bd).aproveitamentoPdf.executar(req.utilizador, req.dados.query);
    res.type('application/pdf').attachment(`aproveitamento-${req.dados.query.trimestre ?? 'trimestre'}.pdf`).send(b);
  };
}

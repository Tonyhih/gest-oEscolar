import { casosDeUsoQuadroHonra } from '../aplicacao/quadroHonra/index.js';

/**
 * Controller do quadro de honra (Fase 3): lê o pedido validado e responde com o mesmo JSON de antes.
 * Responsabilidade única: só HTTP. Inversão de dependências: recebe a fábrica dos casos de uso.
 */
export class QuadroHonraController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoQuadroHonra }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoQuadroHonra } = {}) {
    this.#casos = casosDeUso;
  }

  daEscola = async (req, res) => { res.json(await this.#casos(req.bd).daEscola.executar(req.utilizador, req.dados.query)); };

  especial = async (req, res) => { res.json(await this.#casos(req.bd).especial.executar(req.utilizador)); };

  guardarEspecial = async (req, res) => { res.json(await this.#casos(req.bd).guardarEspecial.executar(req.utilizador, req.dados.body)); };

  publicar = async (req, res) => { res.json(await this.#casos(req.bd).publicar.executar(req.utilizador)); };

  retirar = async (req, res) => { res.json(await this.#casos(req.bd).retirar.executar(req.utilizador)); };

  fotografia = async (req, res) => { res.json(await this.#casos(req.bd).fotografia.executar(req.utilizador, req.dados.params.id)); };

  guardarFotografia = async (req, res) => {
    res.json(await this.#casos(req.bd).guardarFotografia.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  apagarFotografia = async (req, res) => { res.json(await this.#casos(req.bd).apagarFotografia.executar(req.utilizador, req.dados.params.id)); };

  doPortal = async (req, res) => {
    res.json(await this.#casos(req.bd).doPortal.executar(req.utilizador, req.dados.params.id, req.dados.query));
  };

  especialDoPortal = async (req, res) => { res.json(await this.#casos(req.bd).especialDoPortal.executar(req.utilizador, req.dados.params.id)); };

  fotografiaDoPortal = async (req, res) => {
    const { params } = req.dados;
    res.json(await this.#casos(req.bd).fotografiaDoPortal.executar(req.utilizador, params.id, params.aluno));
  };
}

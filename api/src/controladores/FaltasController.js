import { casosDeUsoFaltas } from '../aplicacao/faltas/index.js';

/**
 * Controller das faltas (Fase 3): lê o pedido validado, chama o caso de uso e responde com o mesmo JSON de
 * antes. Sem regras nem SQL (responsabilidade única).
 */
export class FaltasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoFaltas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoFaltas } = {}) {
    this.#casos = casosDeUso;
  }

  marcar = async (req, res) => {
    const { params, query, body } = req.dados;
    res.json(await this.#casos(req.bd).marcar.executar(req.utilizador, params.id, params.disciplinaId, query.data, body, query.versao));
  };

  listar = async (req, res) => { res.json(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.params.id, req.dados.query)); };

  justificar = async (req, res) => {
    res.json(await this.#casos(req.bd).justificar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  resumo = async (req, res) => {
    res.json(await this.#casos(req.bd).resumo.executar(req.utilizador, req.dados.params.id, req.dados.query.trimestre));
  };

  disciplinar = async (req, res) => {
    const { params, body } = req.dados;
    res.status(201).json(await this.#casos(req.bd).disciplinar.executar(req.utilizador, params.id, params.disciplinaId, body));
  };

  anularDisciplinar = async (req, res) => {
    res.json(await this.#casos(req.bd).anularDisciplinar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };
}

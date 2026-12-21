import { casosDeUsoTurmas } from '../aplicacao/turmas/index.js';

/**
 * Controller das turmas, das atribuições de professores, da distribuição, do ranking e da área do professor
 * (Fase 3): lê o pedido validado, chama o caso de uso e responde com o mesmo JSON de antes. Sem regras nem
 * SQL (responsabilidade única).
 */
export class TurmasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoTurmas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoTurmas } = {}) {
    this.#casos = casosDeUso;
  }

  listar = async (req, res) => { res.json(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.query)); };

  obter = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador, req.dados.params.id)); };

  criar = async (req, res) => { res.status(201).json(await this.#casos(req.bd).criar.executar(req.utilizador, req.dados.body)); };

  actualizar = async (req, res) => {
    res.json(await this.#casos(req.bd).actualizar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  listarAtribuicoes = async (req, res) => {
    res.json(await this.#casos(req.bd).listarAtribuicoes.executar(req.utilizador, req.dados.params.id));
  };

  definirAtribuicoes = async (req, res) => {
    res.json(await this.#casos(req.bd).definirAtribuicoes.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  distribuicao = async (req, res) => { res.json(await this.#casos(req.bd).distribuicao.executar(req.utilizador, req.dados.query)); };

  ranking = async (req, res) => {
    res.json(await this.#casos(req.bd).ranking.executar(req.utilizador, req.dados.params.id, req.dados.query));
  };

  areaDoProfessor = async (req, res) => { res.json(await this.#casos(req.bd).areaDoProfessor.executar(req.utilizador)); };
}

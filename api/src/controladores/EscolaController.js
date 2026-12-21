import { casosDeUsoEscola } from '../aplicacao/escola/index.js';

/**
 * Controller dos dados da escola e do logótipo (Fase 3): lê o pedido validado, chama o caso de uso e
 * responde com o mesmo JSON de antes. Sem regras nem SQL (responsabilidade única). A direcção trata da sua
 * escola; o administrador da plataforma trata do logótipo de qualquer escola (…DaEscola, pelo :id).
 */
export class EscolaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoEscola }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoEscola } = {}) {
    this.#casos = casosDeUso;
  }

  escola = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador)); };

  actualizarEscola = async (req, res) => {
    res.json(await this.#casos(req.bd).actualizar.executar(req.utilizador, req.dados.body));
  };

  autorizarTurmas = async (req, res) => {
    res.json(await this.#casos(req.bd).autorizarTurmas.executar(req.utilizador, req.dados.body));
  };

  // A escola do utilizador
  logotipo = async (req, res) => { res.json(await this.#casos(req.bd).logotipo.executar(req.utilizador.escolaId)); };

  guardarLogotipo = async (req, res) => {
    res.json(await this.#casos(req.bd).guardarLogotipo.executar(req.utilizador, req.utilizador.escolaId, req.dados.body));
  };

  apagarLogotipo = async (req, res) => {
    res.json(await this.#casos(req.bd).apagarLogotipo.executar(req.utilizador, req.utilizador.escolaId));
  };

  // Plataforma: a escola do :id
  logotipoDaEscola = async (req, res) => { res.json(await this.#casos(req.bd).logotipo.executar(req.dados.params.id)); };

  guardarLogotipoDaEscola = async (req, res) => {
    res.json(await this.#casos(req.bd).guardarLogotipo.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  apagarLogotipoDaEscola = async (req, res) => {
    res.json(await this.#casos(req.bd).apagarLogotipo.executar(req.utilizador, req.dados.params.id));
  };
}

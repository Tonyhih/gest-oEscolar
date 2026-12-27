import { casosDeUsoFacturacao } from '../aplicacao/facturacao/index.js';

/** Controller da facturação electrónica: lê o pedido validado, chama o caso de uso e responde em JSON. Sem regras nem SQL. */
export class FacturacaoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoFacturacao, cofre?: any }} [dependencias] cofre: onde se guardam as chaves das escolas (CofreFechado) */
  constructor({ casosDeUso = casosDeUsoFacturacao, cofre = null } = {}) {
    this.#casos = (bd) => casosDeUso(bd, { cofre });
  }

  dadosFiscais = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador)); };

  gravarDadosFiscais = async (req, res) => {
    res.json(await this.#casos(req.bd).gravar.executar(req.utilizador, req.dados.body));
  };

  criarEstabelecimento = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).criarEstabelecimento.executar(req.utilizador, req.dados.body));
  };

  actualizarEstabelecimento = async (req, res) => {
    res.json(await this.#casos(req.bd).actualizarEstabelecimento.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  rubricas = async (req, res) => { res.json(await this.#casos(req.bd).rubricas.executar(req.utilizador)); };

  gravarRubricas = async (req, res) => {
    res.json(await this.#casos(req.bd).gravarRubricas.executar(req.utilizador, req.dados.body.rubricas));
  };

  guardarChave = async (req, res) => { res.json(await this.#casos(req.bd).guardarChave.executar(req.utilizador, req.dados.body)); };
}

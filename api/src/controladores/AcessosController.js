import { casosDeUsoAcessos } from '../aplicacao/acessos/index.js';

/**
 * Controller dos acessos ao portal (Fase 3): lê o pedido já validado (req.dados), chama o caso de uso e
 * responde com o mesmo JSON de antes. Sem regras de negócio nem SQL (responsabilidade única).
 * A chave dos códigos vem do pedido (req.chaveCodigos, criada em app.js) e a configuração do construtor.
 */
export class AcessosController {
  #casos;
  #config;

  /** @param {{ config: object, casosDeUso?: typeof casosDeUsoAcessos }} dependencias */
  constructor({ config, casosDeUso = casosDeUsoAcessos }) {
    this.#config = config;
    this.#casos = casosDeUso;
  }

  #de(req) { return this.#casos(req.bd, { chave: req.chaveCodigos, config: this.#config }); }

  // Entradas públicas: activar e recuperar a conta, pedir o acesso
  activar = async (req, res) => { res.json(await this.#de(req).activar.executar(req.dados.body)); };
  recuperar = async (req, res) => { res.json(await this.#de(req).recuperar.executar(req.dados.body)); };
  activarAluno = async (req, res) => { res.json(await this.#de(req).activarAluno.executar(req.dados.body)); };
  recuperarAluno = async (req, res) => { res.json(await this.#de(req).recuperarAluno.executar(req.dados.body)); };
  pedir = async (req, res) => { res.status(202).json(await this.#de(req).pedir.executar(req.dados.body)); };

  // Secretaria, direcção e director de turma
  porTelefone = async (req, res) => {
    res.json(await this.#de(req).procurarPorTelefone.executar(req.utilizador, req.dados.query));
  };

  codigoEncarregado = async (req, res) => {
    res.status(201).json(await this.#de(req).codigoEncarregado.executar(req.utilizador, req.dados.params.id));
  };

  utilizadorEncarregado = async (req, res) => {
    const { params, body } = req.dados;
    res.status(201).json(await this.#de(req).utilizadorEncarregado.executar(req.utilizador, params.id, body));
  };

  codigoAluno = async (req, res) => {
    res.status(201).json(await this.#de(req).codigoAluno.executar(req.utilizador, req.dados.params.id));
  };

  codigosAlunosTurma = async (req, res) => {
    res.status(201).json(await this.#de(req).codigosAlunosTurma.executar(req.utilizador, req.dados.params.id));
  };

  estadoTurma = async (req, res) => {
    res.json(await this.#de(req).estadoTurma.executar(req.utilizador, req.dados.params.id));
  };

  codigosTurma = async (req, res) => {
    res.status(201).json(await this.#de(req).codigosTurma.executar(req.utilizador, req.dados.params.id));
  };

  pedidos = async (req, res) => { res.json(await this.#de(req).pedidos.executar(req.utilizador)); };

  resolverPedido = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#de(req).resolverPedido.executar(req.utilizador, params.id, body));
  };
}

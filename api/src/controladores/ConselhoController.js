import { casosDeUsoConselho } from '../aplicacao/conselho/index.js';

/** Envia um PDF como ficheiro para descarregar. */
const enviarPdf = (res, nome, buffer) => res.type('application/pdf').attachment(nome).send(buffer);

/**
 * Controller do conselho de notas e das vistas anuais (Fase 3): lê o pedido validado, chama o caso de uso
 * e responde com o mesmo JSON ou PDF de antes. Sem regras nem SQL (responsabilidade única).
 */
export class ConselhoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoConselho }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoConselho } = {}) {
    this.#casos = casosDeUso;
  }

  obter = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador, req.dados.params.id)); };

  listar = async (req, res) => { res.json(await this.#casos(req.bd).listar.executar(req.utilizador)); };

  libertar = async (req, res) => {
    res.json(await this.#casos(req.bd).libertar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  retirarLibertacao = async (req, res) => {
    res.json(await this.#casos(req.bd).retirarLibertacao.executar(req.utilizador, req.dados.params.id));
  };

  abrir = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).abrir.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  actualizar = async (req, res) => {
    res.json(await this.#casos(req.bd).actualizar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  votar = async (req, res) => {
    res.json(await this.#casos(req.bd).votar.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  fechar = async (req, res) => { res.json(await this.#casos(req.bd).fechar.executar(req.utilizador, req.dados.params.id)); };

  reabrir = async (req, res) => {
    res.json(await this.#casos(req.bd).reabrir.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  miniPautaAnual = async (req, res) => {
    const { params } = req.dados;
    res.json(await this.#casos(req.bd).miniPautaAnual.executar(req.utilizador, params.id, params.disciplinaId));
  };

  visaoUnica = async (req, res) => { res.json(await this.#casos(req.bd).visaoUnica.executar(req.utilizador, req.dados.params.id)); };

  visaoUnicaPdf = async (req, res) => {
    enviarPdf(res, 'mapa-geral.pdf', await this.#casos(req.bd).visaoUnicaPdf.executar(req.utilizador, req.dados.params.id));
  };

  relatorio = async (req, res) => {
    const { params, query } = req.dados;
    if (query.formato === 'pdf') {
      return enviarPdf(res, 'relatorio-conselho-de-notas.pdf', await this.#casos(req.bd).relatorioPdf.executar(req.utilizador, params.id));
    }
    res.json(await this.#casos(req.bd).relatorio.executar(req.utilizador, params.id));
  };
}

import { casosDeUsoFinancas, casosDeUsoTesouraria } from '../aplicacao/financas/index.js';
import { ApresentadorFinancas as V } from '../vistas/financas/ApresentadorFinancas.js';

/** Envia um PDF como ficheiro para descarregar. */
function enviarPdf(res, nome, buffer) {
  res.type('application/pdf').attachment(nome).send(buffer);
}

/**
 * Controller das finanças: as cobranças e os pagamentos (fase 4 da arquitectura-alvo) e a tesouraria (Fase 3:
 * preçário, dívidas, resumo, relatório e recibos em PDF). Lê o pedido já validado (req.dados), chama o caso de uso
 * e devolve o mesmo JSON ou PDF de antes. Responsabilidade única: só HTTP.
 */
export class FinancasController {
  #casos;

  #tesouraria;

  /** @param {{ casosDeUso?: typeof casosDeUsoFinancas, tesouraria?: typeof casosDeUsoTesouraria }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoFinancas, tesouraria = casosDeUsoTesouraria } = {}) {
    this.#casos = casosDeUso;
    this.#tesouraria = tesouraria;
  }

  ficha = async (req, res) => {
    res.json(V.ficha(await this.#casos(req.bd).obterFicha.executar(req.utilizador, { alunoId: req.dados.params.id })));
  };

  gerar = async (req, res) => {
    res.json(await this.#casos(req.bd).gerarPropinas.executar(req.utilizador, { rubricaId: req.dados.params.id }));
  };

  cobrar = async (req, res) => {
    const { params, body } = req.dados;
    res.status(201).json(await this.#casos(req.bd).criarCobranca.executar(req.utilizador, { alunoId: params.id, ...body }));
  };

  pagar = async (req, res) => {
    const { params, body } = req.dados;
    res.status(201).json(V.pagamento(await this.#casos(req.bd).registarPagamento.executar(req.utilizador, { alunoId: params.id, ...body })));
    req.app?.locals.facturacao?.acordar(); // já gravado: o pedido de factura segue por trás
  };

  anularPagamento = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).anularPagamento.executar(req.utilizador, { id: params.id, ...body }));
    req.app?.locals.facturacao?.acordar();
  };

  anularCobranca = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).anularCobranca.executar(req.utilizador, { id: params.id, ...body }));
  };

  // -------------------------------------------------- Tesouraria

  rubricas = async (req, res) => { res.json(await this.#tesouraria(req.bd).rubricas.executar(req.utilizador, req.dados.query)); };

  criarRubrica = async (req, res) => { res.status(201).json(await this.#tesouraria(req.bd).criarRubrica.executar(req.utilizador, req.dados.body)); };

  actualizarRubrica = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#tesouraria(req.bd).actualizarRubrica.executar(req.utilizador, params.id, body));
  };

  dividas = async (req, res) => { res.json(await this.#tesouraria(req.bd).dividas.executar(req.utilizador, req.dados.query)); };

  dividasPdf = async (req, res) => {
    enviarPdf(res, 'propinas-em-atraso.pdf', await this.#tesouraria(req.bd).dividasPdf.executar(req.utilizador, req.dados.query));
  };

  resumo = async (req, res) => { res.json(await this.#tesouraria(req.bd).resumo.executar(req.utilizador, req.dados.query)); };

  relatorio = async (req, res) => { res.json(await this.#tesouraria(req.bd).relatorio.executar(req.utilizador, req.dados.query)); };

  relatorioPdf = async (req, res) => {
    const { query } = req.dados;
    const pdf = await this.#tesouraria(req.bd).relatorioPdf.executar(req.utilizador, query);
    enviarPdf(res, `relatorio-financeiro-${query.mes ?? new Date().toISOString().slice(0, 7)}.pdf`, pdf);
  };

  recibo = async (req, res) => {
    const { nome, pdf } = await this.#tesouraria(req.bd).recibo.executar(req.utilizador, req.dados.params.id);
    enviarPdf(res, nome, pdf);
  };

  reciboPortal = async (req, res) => {
    const { nome, pdf } = await this.#tesouraria(req.bd).reciboPortal.executar(req.utilizador, req.dados.params.id);
    enviarPdf(res, nome, pdf);
  };
}

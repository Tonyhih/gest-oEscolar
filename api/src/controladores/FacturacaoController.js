import { casosDeUsoFacturacao } from '../aplicacao/facturacao/index.js';
import { casosDeUsoImpressao } from '../aplicacao/facturacao/impressao/index.js';

/** Controller da facturação electrónica: lê o pedido validado, chama o caso de uso e responde em JSON ou com o PDF. Sem regras nem SQL. */
export class FacturacaoController {
  #casos;

  #impressao;

  /**
   * @param {{ casosDeUso?: typeof casosDeUsoFacturacao, impressao?: typeof casosDeUsoImpressao, cofre?: any, programa?: { nome: string, validacao: string }|null }} [dependencias]
   *   cofre: onde se guardam as chaves das escolas (CofreFechado); programa: como está registado na AGT
   */
  constructor({ casosDeUso = casosDeUsoFacturacao, impressao = casosDeUsoImpressao, cofre = null, programa = null } = {}) {
    this.#casos = (bd) => casosDeUso(bd, { cofre });
    this.#impressao = (bd) => impressao(bd, { programa });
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

  acompanhar = async (req, res) => { res.json(await this.#casos(req.bd).acompanhar.executar(req.utilizador)); };

  pedirSeries = async (req, res) => { res.status(202).json(await this.#casos(req.bd).pedirSeries.executar(req.utilizador)); };

  marcarContingenciaAvisada = async (req, res) => { res.json(await this.#casos(req.bd).marcarContingenciaAvisada.executar(req.utilizador, req.dados.params.id)); };

  marcarDiferencaVista = async (req, res) => { res.json(await this.#casos(req.bd).marcarDiferencaVista.executar(req.utilizador, req.dados.params.id)); };

  tratarRecusa = async (req, res) => { res.json(await this.#casos(req.bd).tratarRecusa.executar(req.utilizador, req.dados.params.id, req.dados.body)); };

  facturarPagamento = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).facturarPagamento.executar(req.utilizador, { pagamentoId: req.dados.params.id, estabelecimentoId: req.dados.body.estabelecimento }));
  };

  facturarMeses = async (req, res) => { res.status(201).json(await this.#casos(req.bd).facturarMeses.executar(req.utilizador, req.dados.params.id)); };

  factura = async (req, res) => { res.json(await this.#casos(req.bd).factura.executar(req.utilizador, req.dados.params.id)); };

  passarNota = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).passarNota.executar(req.utilizador, { facturaId: req.dados.params.id, ...req.dados.body }));
  };

  substituir = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).substituir.executar(req.utilizador, { documentoId: req.dados.params.id, ...req.dados.body }));
  };

  imprimir = (req, res) => this.#enviarFactura(this.#impressao(req.bd).imprimir, req, res);

  imprimirDoPortal = (req, res) => this.#enviarFactura(this.#impressao(req.bd).imprimirDoPortal, req, res);

  async #enviarFactura(caso, req, res) {
    const { params, body } = req.dados;
    const { nome, pdf } = await caso.executar(req.utilizador, { documentoId: params.id, formato: body.formato });
    res.type('application/pdf').attachment(nome).send(pdf);
  }
}

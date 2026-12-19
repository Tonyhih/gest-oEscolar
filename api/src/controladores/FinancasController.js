import { casosDeUsoFinancas } from '../aplicacao/financas/index.js';
import { ApresentadorFinancas as V } from '../vistas/financas/ApresentadorFinancas.js';

/**
 * Controller das cobranças e dos pagamentos (fase 4 da arquitectura-alvo): lê o pedido já validado
 * (req.dados), chama o caso de uso e devolve a vista JSON. O preçário, os relatórios e os recibos em PDF
 * continuam no controlador de finanças de src/controllers.
 */
export class FinancasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoFinancas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoFinancas } = {}) {
    this.#casos = casosDeUso;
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
  };

  anularPagamento = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).anularPagamento.executar(req.utilizador, { id: params.id, ...body }));
  };

  anularCobranca = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).anularCobranca.executar(req.utilizador, { id: params.id, ...body }));
  };
}

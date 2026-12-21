import { casosDeUsoCobranca } from '../aplicacao/cobranca/index.js';

/**
 * Controller da cobrança da plataforma (Fase 3): lê o pedido validado, chama o caso de uso e responde com
 * o mesmo JSON ou PDF de antes. Sem regras nem SQL (responsabilidade única).
 */
export class CobrancaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoCobranca }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoCobranca } = {}) {
    this.#casos = casosDeUso;
  }

  /** Um handler JSON: `fn(casos, u, dados)` dá o corpo; `estado` 201 para o que cria. */
  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  definicoes = this.#acao((c) => c.definicoes.executar());
  actualizarDefinicoes = this.#acao((c, u, d) => c.actualizarDefinicoes.executar(u, d.body));
  resumo = this.#acao((c) => c.resumo.executar());
  definirPreco = this.#acao((c, u, d) => c.definirPreco.executar(u, d.params.id, d.body));
  emitir = this.#acao((c, u, d) => c.emitir.executar(u, d.params.id, d.body), 201);
  listar = this.#acao((c, u, d) => c.listar.executar(d.query));
  pagamento = this.#acao((c, u, d) => c.pagamento.executar(u, d.params.id, d.body));
  auditoria = this.#acao((c, u, d) => c.auditoria.executar(d.query));

  pdf = async (req, res) => {
    const { nome, buffer } = await this.#casos(req.bd).pdf.executar(req.dados.params.id);
    res.type('application/pdf').attachment(nome).send(buffer);
  };
}

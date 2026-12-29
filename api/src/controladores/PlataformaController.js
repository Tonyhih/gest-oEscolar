import { casosDeUsoPlataforma } from '../aplicacao/plataforma/index.js';
import { ligacoesEmail } from '../aplicacao/email/index.js';

/**
 * Controller do administrador da plataforma (Fase 3): escolas, director e equipa, palavra-passe do director.
 * Lê o pedido validado, chama o caso de uso e responde com o mesmo JSON ou ficheiro de antes.
 * Sem regras nem SQL (responsabilidade única).
 */
export class PlataformaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoPlataforma }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoPlataforma } = {}) {
    this.#casos = casosDeUso;
  }

  /** Um handler JSON: `fn(casos, u, dados)` dá o corpo; `estado` 201 para o que cria. */
  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u, d) => c.listar.executar(d.query));
  criar = this.#acao((c, u, d) => c.criar.executar(u, d.body), 201);
  actualizar = this.#acao((c, u, d) => c.actualizar.executar(u, d.params.id, d.body));
  actualizarNome = this.#acao((c, u, d) => c.actualizarNome.executar(u, d.params.id, d.body));
  actualizarLocal = this.#acao((c, u, d) => c.actualizarLocal.executar(u, d.params.id, d.body));
  ligarFacturacao = this.#acao((c, u, d) => c.ligarFacturacao.executar(u, d.params.id, d.body));
  // O director recebe a ligação para confirmar o email (uma falha no envio não desfaz a conta)
  criarDirector = async (req, res) => {
    const r = await this.#casos(req.bd).criarDirector.executar(req.utilizador, req.dados.params.id, req.dados.body);
    if (r.utilizador?.email) await ligacoesEmail(req.bd).confirmacoesDasContasNovas([r.utilizador.id]);
    res.status(201).json(r);
  };
  equipa = this.#acao((c, u, d) => c.equipa.executar(d.params.id));
  mudarDirector = this.#acao((c, u, d) => c.mudarDirector.executar(u, d.params.id, d.body));
  redefinirPalavraPasseDirector = this.#acao((c, u, d) => c.redefinirPalavraPasseDirector.executar(u, d.params.id, d.body));
  pedidosPalavraPasse = this.#acao((c, u, d) => c.pedidosPalavraPasse.executar(d.params.id));

  notaPedidoPalavraPasse = async (req, res) => {
    const { params, query } = req.dados;
    res.type('application/pdf').attachment('pedido-redefinicao-palavra-passe-director.pdf')
      .send(await this.#casos(req.bd).notaPedidoPalavraPasse.executar(params.id, query));
  };

  pedidoPalavraPasse = async (req, res) => {
    const { params } = req.dados;
    const p = await this.#casos(req.bd).pedidoPalavraPasse.executar(params.id, params.pedidoId);
    res.set('Cache-Control', 'no-store');
    res.type(p.tipo).attachment(p.nome).send(p.bytes);
  };
}

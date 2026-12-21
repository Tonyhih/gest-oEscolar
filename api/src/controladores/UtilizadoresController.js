import { casosDeUsoUtilizadores } from '../aplicacao/utilizadores/index.js';
import { ligacoesEmail } from '../aplicacao/email/index.js';

/**
 * Controller da equipa da escola (Fase 3): lê o pedido validado, chama o caso de uso e responde com o mesmo
 * JSON ou PDF de antes. Sem regras nem SQL (responsabilidade única).
 */
export class UtilizadoresController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoUtilizadores }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoUtilizadores } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listar = this.#acao((c, u, d) => c.listar.executar(u, d.query));
  // Contas novas com email: a pessoa recebe a ligação para o confirmar (uma falha no envio não desfaz a conta)
  criar = async (req, res) => {
    const r = await this.#casos(req.bd).criar.executar(req.utilizador, req.dados.body);
    if (r.utilizador.email) await ligacoesEmail(req.bd).confirmacoesDasContasNovas([r.utilizador.id]);
    res.status(201).json(r);
  };

  importar = async (req, res) => {
    const r = await this.#casos(req.bd).importar.executar(req.utilizador, req.dados.body.linhas);
    await ligacoesEmail(req.bd).confirmacoesDasContasNovas(r.criados.filter((c) => c.utilizador.email).map((c) => c.utilizador.id));
    res.status(201).json(r);
  };
  actualizar = this.#acao((c, u, d) => c.actualizar.executar(u, d.params.id, d.body));
  reporPalavraPasse = this.#acao((c, u, d) => c.reporPalavraPasse.executar(u, d.params.id));

  credenciaisPdf = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('application/pdf').attachment('lista-de-acessos.pdf').send(await this.#casos(req.bd).credenciaisPdf.executar(req.utilizador));
  };
}

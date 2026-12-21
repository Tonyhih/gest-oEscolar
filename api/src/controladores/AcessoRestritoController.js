import { casosDeUsoAcessoRestrito } from '../aplicacao/acessoRestrito/index.js';

/** Controller do acesso restrito do administrador (Fase 3): o mesmo JSON de antes, sem regras nem SQL. */
export class AcessoRestritoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoAcessoRestrito }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoAcessoRestrito } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn) {
    return async (req, res) => { res.json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {}, req.sessao)); };
  }

  estado = this.#acao((c, u, d, s) => c.estado.executar(u, s));
  entrar = this.#acao((c, u, d, s) => c.entrar.executar(u, s, d.body));
  sair = this.#acao((c, u, d, s) => c.sair.executar(u, s));
  pedidoObrigatorio = this.#acao((c, u, d) => c.pedidoObrigatorio.executar(u, d.body));
}

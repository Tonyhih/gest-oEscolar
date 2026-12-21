import { casosDeUsoAvisos } from '../aplicacao/avisos/index.js';

/**
 * Controller dos avisos (Fase 3): os do portal, os da direcção à equipa e o lembrete aos professores, com o
 * mesmo JSON de antes. Sem regras nem SQL (responsabilidade única).
 */
export class AvisosController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoAvisos }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoAvisos } = {}) {
    this.#casos = casosDeUso;
  }

  #acao(fn) {
    return async (req, res) => { res.json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  portal = this.#acao((c, u) => c.portal.executar(u));
  lerPortal = this.#acao((c, u, d) => c.lerPortal.executar(u, d.body));
  equipa = this.#acao((c, u) => c.equipa.executar(u));
  lerEquipa = this.#acao((c, u, d) => c.lerEquipa.executar(u, d.body));
  lembrarProfessores = this.#acao((c, u, d) => c.lembrarProfessores.executar(u, d.body));
}

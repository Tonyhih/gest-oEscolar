import { casosDeUsoAuditoria } from '../aplicacao/auditoria/index.js';

/** Controller da consulta da auditoria (Fase 3): só HTTP; responde com o mesmo JSON de antes. */
export class AuditoriaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoAuditoria }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoAuditoria } = {}) {
    this.#casos = casosDeUso;
  }

  listar = async (req, res) => { res.json(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.query)); };

  /** As alterações nas mini-pautas do próprio professor. */
  doProfessor = async (req, res) => { res.json(await this.#casos(req.bd).doProfessor.executar(req.utilizador, req.dados.query)); };
}

import { casosDeUsoDireccaoTurma } from '../aplicacao/direccaoTurma/index.js';

/** Controller do director de turma (Fase 3): o mesmo JSON e o mesmo PDF de antes, sem regras nem SQL. */
export class DireccaoTurmaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoDireccaoTurma }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoDireccaoTurma } = {}) {
    this.#casos = casosDeUso;
  }

  painel = async (req, res) => {
    res.json(await this.#casos(req.bd).painel.executar(req.utilizador, req.dados.params.id, req.dados.query));
  };

  contactos = async (req, res) => {
    res.json(await this.#casos(req.bd).contactos.executar(req.utilizador, req.dados.params.id));
  };

  listaReuniao = async (req, res) => {
    const b = await this.#casos(req.bd).listaReuniao.executar(req.utilizador, req.dados.params.id);
    res.type('application/pdf').attachment('lista-reuniao-encarregados.pdf').send(b);
  };
}

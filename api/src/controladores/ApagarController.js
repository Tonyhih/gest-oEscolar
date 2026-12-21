import { casosDeUsoApagar } from '../aplicacao/apagar/index.js';

/**
 * Controller de apagar (Fase 3): um handler por tipo de registo, com o mesmo 204 de antes. Os outros módulos
 * (turmas, equipa, estrutura, preçário) recebem estes handlers nas suas rotas. Sem regras nem SQL.
 */
export class ApagarController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoApagar }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoApagar } = {}) {
    this.#casos = casosDeUso;
  }

  #apagar(tipo) {
    return async (req, res) => {
      await this.#casos(req.bd)[tipo].executar(req.utilizador, req.dados.params.id);
      res.status(204).end();
    };
  }

  turma = this.#apagar('turma');
  utilizador = this.#apagar('utilizador');
  ano = this.#apagar('ano');
  classe = this.#apagar('classe');
  curso = this.#apagar('curso');
  disciplina = this.#apagar('disciplina');
  plano = this.#apagar('plano');
  rubrica = this.#apagar('rubrica');
}

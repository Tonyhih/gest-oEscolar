import { casosDeUsoEstrutura } from '../aplicacao/estrutura/index.js';

/**
 * Controller da estrutura de ensino (Fase 3): anos lectivos, prolongamentos, classes, cursos, disciplinas e
 * planos curriculares. Lê o pedido validado, chama o caso de uso e responde com o mesmo JSON de antes.
 * Sem regras nem SQL (responsabilidade única).
 */
export class EstruturaController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoEstrutura }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoEstrutura } = {}) {
    this.#casos = casosDeUso;
  }

  /** Um handler: `fn(casos, req)` dá o corpo; `estado` 201 para o que cria. */
  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listarAnos = this.#acao((c, u) => c.listarAnos.executar(u));
  criarAno = this.#acao((c, u, d) => c.criarAno.executar(u, d.body), 201);
  actualizarAno = this.#acao((c, u, d) => c.actualizarAno.executar(u, d.params.id, d.body));
  activarAno = this.#acao((c, u, d) => c.activarAno.executar(u, d.params.id));
  listarProlongamentos = this.#acao((c, u, d) => c.listarProlongamentos.executar(u, d.params.id));
  prolongarTrimestreTurma = this.#acao((c, u, d) => c.prolongarTrimestreTurma.executar(u, d.params.id, d.params.n, d.body.ate));
  catalogo = this.#acao((c) => c.catalogo.executar());
  listarClasses = this.#acao((c, u) => c.listarClasses.executar(u));
  criarClasse = this.#acao((c, u, d) => c.criarClasse.executar(u, d.body), 201);
  actualizarClasse = this.#acao((c, u, d) => c.actualizarClasse.executar(u, d.params.id, d.body));
  listarCursos = this.#acao((c, u) => c.listarCursos.executar(u));
  criarCurso = this.#acao((c, u, d) => c.criarCurso.executar(u, d.body), 201);
  actualizarCurso = this.#acao((c, u, d) => c.actualizarCurso.executar(u, d.params.id, d.body));
  listarDisciplinas = this.#acao((c, u) => c.listarDisciplinas.executar(u));
  criarDisciplina = this.#acao((c, u, d) => c.criarDisciplina.executar(u, d.body), 201);
  actualizarDisciplina = this.#acao((c, u, d) => c.actualizarDisciplina.executar(u, d.params.id, d.body));
  listarPlanos = this.#acao((c, u, d) => c.listarPlanos.executar(u, d.query));
  criarPlano = this.#acao((c, u, d) => c.criarPlano.executar(u, d.body), 201);
  substituirPlano = this.#acao((c, u, d) => c.substituirPlano.executar(u, d.params.id, d.body));
  cursosDoCatalogo = this.#acao((c, u) => c.cursosDoCatalogo.executar(u));
  disciplinasDoCatalogo = this.#acao((c, u) => c.disciplinasDoCatalogo.executar(u));
  grelhaDoCatalogo = this.#acao((c, u, d) => c.grelhaDoCatalogo.executar(u, d.params));
  gravarPlanoDoCatalogo = this.#acao((c, u, d) => c.gravarPlanoDoCatalogo.executar(u, d.body));
  prepararTurmaDoCatalogo = this.#acao((c, u, d) => c.prepararTurmaDoCatalogo.executar(u, d.body));
}

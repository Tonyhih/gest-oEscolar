import { casosDeUsoPessoas } from '../aplicacao/pessoas/index.js';

/**
 * Controller das pessoas da escola (Fase 3): alunos, encarregados e professores. Lê o pedido validado, chama
 * o caso de uso e responde com o mesmo JSON de antes. Sem regras nem SQL (responsabilidade única).
 */
export class PessoasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoPessoas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoPessoas } = {}) {
    this.#casos = casosDeUso;
  }

  /** Um handler: `fn(casos, u, dados)` dá o corpo; `estado` 201 para o que cria. */
  #acao(fn, estado = 200) {
    return async (req, res) => { res.status(estado).json(await fn(this.#casos(req.bd), req.utilizador, req.dados ?? {})); };
  }

  listarAlunos = this.#acao((c, u, d) => c.listarAlunos.executar(u, d.query));
  obterAluno = this.#acao((c, u, d) => c.obterAluno.executar(u, d.params.id));
  criarAluno = this.#acao((c, u, d) => c.criarAluno.executar(u, d.body), 201);
  actualizarAluno = this.#acao((c, u, d) => c.actualizarAluno.executar(u, d.params.id, d.body));
  definirEncarregados = this.#acao((c, u, d) => c.definirEncarregados.executar(u, d.params.id, d.body));
  listarEncarregados = this.#acao((c, u, d) => c.listarEncarregados.executar(u, d.query));
  criarEncarregado = this.#acao((c, u, d) => c.criarEncarregado.executar(u, d.body), 201);
  listarProfessores = this.#acao((c, u) => c.listarProfessores.executar(u));
  criarProfessor = this.#acao((c, u, d) => c.criarProfessor.executar(u, d.body), 201);
  actualizarProfessor = this.#acao((c, u, d) => c.actualizarProfessor.executar(u, d.params.id, d.body));
}

import { proibido } from '../../middleware/erros.js';
import { ehPedagogica } from '../../middleware/autorizacao.js';

/** RN08: só o professor atribuído lança notas e faltas nesta disciplina. */
export function exigirProfessorDaDisciplina(u, turma, disciplinaId) {
  if (u.perfil !== 'professor' || !turma.disciplinasDoProfessor.includes(disciplinaId)) {
    throw proibido('Só o professor atribuído a esta disciplina pode lançar notas e faltas.');
  }
}

/** Quem pode ver as notas de uma disciplina: direcção, secretaria, coordenação, DT e o professor da disciplina. */
export function exigirLeituraDisciplina(u, turma, disciplinaId) {
  if (u.perfil !== 'professor') return;
  if (!turma.ehDirectorTurma && !turma.disciplinasDoProfessor.includes(disciplinaId)) {
    throw proibido('Só pode ver as notas das disciplinas que lecciona.');
  }
}

/**
 * Política de acesso às notas de um utilizador. A turma já vem verificada (obterTurmaAcessivel: é da
 * escola e, para um professor, ele dá aulas nela ou é o director de turma).
 */
export class AcessoNotas {
  #u;

  constructor(utilizador) {
    this.#u = utilizador;
    Object.freeze(this);
  }

  /** O director tem acesso mestre: lança e altera tudo, com justificação fora do prazo. */
  get ehDirector() { return this.#u.perfil === 'director'; }

  exigirLeitura(turma, disciplinaId) { exigirLeituraDisciplina(this.#u, turma, disciplinaId); }

  exigirLancamento(turma, disciplinaId) {
    if (!this.ehDirector) exigirProfessorDaDisciplina(this.#u, turma, disciplinaId);
  }

  /** O exame é lançado pelo professor da disciplina, pela secretaria ou pelo director. */
  exigirLancamentoExame(turma, disciplinaId) {
    if (this.#u.perfil === 'professor') exigirProfessorDaDisciplina(this.#u, turma, disciplinaId);
  }

  exigirLancamentoDescritivo() {
    if (this.#u.perfil !== 'professor' && !this.ehDirector) throw proibido('Só os professores da turma lançam a avaliação descritiva.');
  }

  exigirPublicacao(turma) {
    if (!ehPedagogica(this.#u) && !turma.ehDirectorTurma) throw proibido('Só o director de turma ou a direcção pedagógica publicam as notas.');
  }

  /** Nome da acção na auditoria: as do director ficam distinguidas («lancar_director»). */
  accao(base) { return this.ehDirector ? `${base}_director` : base; }

  /** Só a justificação do director fica na auditoria. */
  justificacao(texto) { return this.ehDirector ? texto ?? null : null; }
}

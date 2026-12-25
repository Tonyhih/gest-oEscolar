import { proibido } from '../partilhado/erros.js';
import { ehPedagogica } from '../partilhado/perfis.js';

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
  #mestreConselho;

  /**
   * @param {{ perfil: string }} utilizador
   * @param {{ mestreConselho?: boolean }} [opcoes]  o director de turma com o acesso mestre do conselho de notas
   *   libertado para hoje: edita as notas de todas as disciplinas da sua turma
   */
  constructor(utilizador, { mestreConselho = false } = {}) {
    this.#u = utilizador;
    this.#mestreConselho = Boolean(mestreConselho);
    Object.freeze(this);
  }

  /** O director tem acesso mestre: lança e altera tudo, com justificação fora do prazo. */
  get ehDirector() { return this.#u.perfil === 'director'; }

  /** Acesso mestre: o do director (toda a escola) ou o do conselho de notas (a turma do director de turma). */
  get ehMestre() { return this.ehDirector || this.#mestreConselho; }

  exigirLeitura(turma, disciplinaId) { exigirLeituraDisciplina(this.#u, turma, disciplinaId); }

  exigirLancamento(turma, disciplinaId) {
    if (!this.ehMestre) exigirProfessorDaDisciplina(this.#u, turma, disciplinaId);
  }

  /** O exame é lançado pelo professor da disciplina, pela secretaria ou pelo director. */
  exigirLancamentoExame(turma, disciplinaId) {
    if (this.#u.perfil === 'professor' && !this.ehMestre) exigirProfessorDaDisciplina(this.#u, turma, disciplinaId);
  }

  exigirLancamentoDescritivo() {
    if (this.#u.perfil !== 'professor' && !this.ehDirector) throw proibido('Só os professores da turma lançam a avaliação descritiva.');
  }

  exigirPublicacao(turma) {
    if (!ehPedagogica(this.#u) && !turma.ehDirectorTurma) throw proibido('Só o director de turma ou a direcção pedagógica publicam as notas.');
  }

  /** Nome da acção na auditoria: as do acesso mestre ficam distinguidas («lancar_director», «lancar_conselho»). */
  accao(base) { return this.ehDirector ? `${base}_director` : this.#mestreConselho ? `${base}_conselho` : base; }

  /** Só a justificação do acesso mestre fica na auditoria. */
  justificacao(texto) { return this.ehMestre ? texto ?? null : null; }
}

import { SABADO, TEMPOS_POR_DIA } from './RegrasHorario.js';

const TURNOS = ['manha', 'tarde', 'noite'];
const NOMES = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

/**
 * As folhas do horário para imprimir (RF119): uma por turma ou uma por professor. Sem SQL, HTTP nem PDF.
 *
 * Uma folha tem um bloco por turno. Cada bloco tem as linhas dos tempos; cada linha, uma célula por dia ({ linha1, linha2 }
 * ou null). Ao sábado as aulas são de manhã: na folha de um professor ficam no bloco da manhã.
 */
export class FolhasHorario {
  #turmas;
  #professores;
  #disciplinas;
  #aulas;

  /**
   * @param {{ turmas: { id, designacao, turno, sala?, directorTurma?, disciplinas: { id, nome }[] }[],
   *   professores: { id, nome }[], aulas: { turma, dia, tempo, disciplina, professor }[] }} dados
   */
  constructor({ turmas, professores, aulas }) {
    this.#turmas = new Map(turmas.map((t) => [t.id, t]));
    this.#professores = professores;
    this.#disciplinas = new Map(turmas.flatMap((t) => t.disciplinas.map((d) => [d.id, d.nome])));
    this.#aulas = aulas;
  }

  /** As folhas das turmas com aulas (ou só a de uma). */
  porTurma(id) {
    const nomes = new Map(this.#professores.map((p) => [p.id, p.nome]));
    return [...this.#turmas.values()].filter((t) => !id || t.id === id).flatMap((t) => {
      const aulas = this.#aulas.filter((a) => a.turma === t.id);
      if (!aulas.length) return [];
      const celulas = aulas.map((a) => ({ ...a, bloco: t.turno, linha1: this.#disciplinas.get(a.disciplina), linha2: nomes.get(a.professor) ?? '' }));
      return [{ titulo: t.designacao, info: [['Turma', t.designacao], ['Sala', t.sala], ['Director(a) de turma', t.directorTurma]], ...FolhasHorario.#semana(celulas) }];
    });
  }

  /** As folhas dos professores com aulas (ou só a de um). */
  porProfessor(id) {
    return this.#professores.filter((p) => !id || p.id === id).flatMap((p) => {
      const aulas = this.#aulas.filter((a) => a.professor === p.id);
      if (!aulas.length) return [];
      const celulas = aulas.map((a) => {
        const t = this.#turmas.get(a.turma);
        return { ...a, bloco: a.dia === SABADO ? 'manha' : t.turno, linha1: t.designacao, linha2: this.#disciplinas.get(a.disciplina) };
      });
      return [{ titulo: p.nome, info: [['Professor(a)', p.nome], ['Tempos por semana', String(aulas.length)], ['Turmas', String(new Set(aulas.map((a) => a.turma)).size)]],
        ...FolhasHorario.#semana(celulas) }];
    });
  }

  /** Os dias da folha (o sábado só quando tem aulas) e os blocos com as células no lugar. */
  static #semana(celulas) {
    const dias = celulas.some((c) => c.dia === SABADO) ? SABADO : SABADO - 1;
    const blocos = TURNOS.filter((t) => celulas.some((c) => c.bloco === t)).map((turno) => {
      // Um bloco da tarde ou da noite só tem a coluna do sábado quando lá há aulas (a folha de uma turma da noite)
      const colunas = celulas.some((c) => c.bloco === turno && c.dia === SABADO) ? SABADO : SABADO - 1;
      const linhas = Array.from({ length: TEMPOS_POR_DIA }, () => Array(colunas).fill(null));
      for (const c of celulas) if (c.bloco === turno) linhas[c.tempo - 1][c.dia - 1] = { linha1: c.linha1, linha2: c.linha2 };
      return { turno: NOMES[turno], linhas };
    });
    return { dias, blocos };
  }
}

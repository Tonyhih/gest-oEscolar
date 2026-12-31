import { HorasTempos } from './HorasTempos.js';
import { CoresDisciplinas } from './CoresDisciplinas.js';
import { SABADO, TEMPOS_POR_DIA } from './RegrasHorario.js';

const TURNOS = ['manha', 'tarde', 'noite'];
const NOMES = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

/**
 * As folhas do horário (RF119, RF120): a semana de cada turma ou de cada professor, para o PDF e para o portal. Sem SQL,
 * HTTP nem PDF.
 *
 * Uma folha tem um bloco por turno. Cada bloco tem as horas e as linhas dos tempos; cada linha, uma célula por dia
 * ({ linha1, linha2, curto, cor? } ou null; cor: { fundo, texto } da disciplina). Ao sábado as aulas são de manhã: na folha de um professor ficam no bloco da manhã;
 * na de uma turma da tarde ou da noite, a célula leva a sua própria hora, diferente da hora da linha.
 */
export class FolhasHorario {
  #turmas;
  #aulas;
  #horas;
  #cores;

  /**
   * As aulas trazem os nomes: uma disciplina que saiu do plano continua no horário gravado até se gerar de novo.
   * @param {{ turmas: { id, designacao, turno, sala?, directorTurma? }[],
   *   aulas: { turma, dia, tempo, disciplina: { nome, sigla }, professor: { id, nome } }[],
   *   horas?: HorasTempos, cores?: CoresDisciplinas }} dados
   */
  constructor({ turmas, aulas, horas = new HorasTempos(), cores = new CoresDisciplinas([]) }) {
    this.#horas = horas;
    this.#cores = cores;
    this.#turmas = new Map(turmas.map((t) => [t.id, t]));
    this.#aulas = aulas.filter((a) => this.#turmas.has(a.turma));
  }

  /** As folhas das turmas com aulas (ou só a de uma). */
  porTurma(id) {
    return [...this.#turmas.values()].filter((t) => !id || t.id === id).flatMap((t) => {
      const aulas = this.#aulas.filter((a) => a.turma === t.id);
      if (!aulas.length) return [];
      const celulas = aulas.map((a) => ({ ...a, bloco: t.turno, linha1: a.disciplina.nome, linha2: a.professor.nome, curto: a.disciplina.sigla }));
      return [{ titulo: t.designacao, info: [['Turma', t.designacao], ['Sala', t.sala], ['Director(a) de turma', t.directorTurma]], ...this.#semana(celulas) }];
    });
  }

  /** As folhas dos professores com aulas, por ordem alfabética (ou só a de um). */
  porProfessor(id) {
    const professores = [...new Map(this.#aulas.map((a) => [a.professor.id, a.professor])).values()]
      .filter((p) => !id || p.id === id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
    return professores.map((p) => {
      const aulas = this.#aulas.filter((a) => a.professor.id === p.id);
      const celulas = aulas.map((a) => {
        const t = this.#turmas.get(a.turma);
        return { ...a, bloco: a.dia === SABADO ? 'manha' : t.turno, linha1: t.designacao, linha2: a.disciplina.nome, curto: a.disciplina.sigla };
      });
      return { titulo: p.nome, info: [['Professor(a)', p.nome], ['Tempos por semana', String(aulas.length)], ['Turmas', String(new Set(aulas.map((a) => a.turma)).size)]],
        ...this.#semana(celulas) };
    });
  }

  /** Os dias da folha (o sábado só quando tem aulas) e os blocos com as células no lugar. */
  #semana(celulas) {
    const doSabado = this.#horas.textos('manha');
    const dias = celulas.some((c) => c.dia === SABADO) ? SABADO : SABADO - 1;
    const blocos = TURNOS.filter((t) => celulas.some((c) => c.bloco === t)).map((turno) => {
      // Um bloco da tarde ou da noite só tem a coluna do sábado quando lá há aulas (a folha de uma turma da noite)
      const colunas = celulas.some((c) => c.bloco === turno && c.dia === SABADO) ? SABADO : SABADO - 1;
      const linhas = Array.from({ length: TEMPOS_POR_DIA }, () => Array(colunas).fill(null));
      for (const c of celulas) {
        if (c.bloco !== turno) continue;
        const outraHora = c.dia === SABADO && turno !== 'manha' ? { hora: doSabado[c.tempo - 1] } : {};
        const cor = this.#cores.de(c.disciplina.nome);
        linhas[c.tempo - 1][c.dia - 1] = { linha1: c.linha1, linha2: c.linha2, curto: c.curto, ...outraHora, ...(cor && { cor }) };
      }
      return { turno: NOMES[turno], horas: this.#horas.textos(turno), linhas };
    });
    return { dias, blocos };
  }
}

import { HorasTempos } from './HorasTempos.js';
import { CoresDisciplinas } from './CoresDisciplinas.js';
import { EspacosHorario } from './EspacosHorario.js';
import { RegrasHorario, SABADO, TEMPOS_POR_DIA } from './RegrasHorario.js';

const TURNOS = ['manha', 'tarde', 'noite'];
const NOMES = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

/**
 * As folhas do horário (RF119, RF120): a semana de cada turma ou de cada professor, para o PDF e para o portal. Sem SQL,
 * HTTP nem PDF.
 *
 * Uma folha tem um bloco por turno. Cada bloco tem as horas e as linhas dos tempos; cada linha, uma célula por dia
 * ({ linha1, linha2, curto, espaco?, cor? } ou null; espaco: onde é a aula, só quando é num espaço da escola (RF132);
 * cor: { fundo, texto } da disciplina). Ao sábado as aulas são de manhã: na folha de um professor ficam no bloco da manhã;
 * na de uma turma da tarde ou da noite, a célula leva a sua própria hora, diferente da hora da linha. As aulas no
 * período oposto (RF126, RF127) ficam, na folha da turma, num segundo bloco só com os tempos usados (tempos: os seus números).
 */
export class FolhasHorario {
  #turmas;
  #aulas;
  #horas;
  #cores;
  #espacos = new Map(); // a aula → o nome do espaço

  /**
   * As aulas trazem os nomes: uma disciplina que saiu do plano continua no horário gravado até se gerar de novo.
   * @param {{ turmas: { id, designacao, turno, sala?, directorTurma? }[],
   *   aulas: { turma, dia, tempo, oposto?, disciplina: { id?, nome, sigla }, professor: { id, nome } }[],
   *   horas?: HorasTempos, cores?: CoresDisciplinas, espacos?: { nome: string, disciplinas: { id, tempos }[] }[] }} dados
   */
  constructor({ turmas, aulas, horas = new HorasTempos(), cores = new CoresDisciplinas([]), espacos = [] }) {
    this.#horas = horas;
    this.#cores = cores;
    this.#turmas = new Map(turmas.map((t) => [t.id, t]));
    this.#aulas = aulas.filter((a) => this.#turmas.has(a.turma));
    const lugares = this.#aulas.map((aula) => ({ aula, turma: aula.turma, disciplina: aula.disciplina.id, lugar: RegrasHorario.lugar(aula.dia, aula.tempo, aula.oposto) }));
    for (const { espaco, aulas: la } of new EspacosHorario(espacos).distribuir(lugares)) for (const { aula } of la) this.#espacos.set(aula, espaco.nome);
  }

  /** As folhas das turmas com aulas (ou só a de uma). */
  porTurma(id) {
    return [...this.#turmas.values()].filter((t) => !id || t.id === id).flatMap((t) => {
      const aulas = this.#aulas.filter((a) => a.turma === t.id);
      if (!aulas.length) return [];
      const celulas = aulas.map((a) => ({ ...a, espaco: this.#espacos.get(a), bloco: RegrasHorario.periodo(t.turno, 0, a.oposto), linha1: a.disciplina.nome, linha2: a.professor.nome, curto: a.disciplina.sigla }));
      return [{ titulo: t.designacao, info: [['Turma', t.designacao], ['Sala', t.sala], ['Director(a) de turma', t.directorTurma]], ...this.#semana(celulas, t.turno) }];
    });
  }

  /** As folhas dos professores com aulas, por ordem alfabética (ou só a de um). Fichas com o mesmo nome: uma folha só. */
  porProfessor(id) {
    const pessoas = new Map();
    for (const a of this.#aulas) {
      const chave = RegrasHorario.pessoa(a.professor.nome);
      if (!pessoas.has(chave)) pessoas.set(chave, { nome: a.professor.nome, aulas: [] });
      pessoas.get(chave).aulas.push(a);
    }
    const escolhidas = [...pessoas.values()].filter(({ aulas }) => !id || aulas.some((a) => a.professor.id === id));
    return escolhidas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt')).map(({ nome, aulas }) => {
      const celulas = aulas.map((a) => {
        const t = this.#turmas.get(a.turma);
        return { ...a, espaco: this.#espacos.get(a), bloco: RegrasHorario.periodo(t.turno, a.dia, a.oposto), linha1: t.designacao, linha2: a.disciplina.nome, curto: a.disciplina.sigla };
      });
      return { titulo: nome, info: [['Professor(a)', nome], ['Tempos por semana', String(aulas.length)], ['Turmas', String(new Set(aulas.map((a) => a.turma)).size)]],
        ...this.#semana(celulas) };
    });
  }

  /**
   * Os dias da folha (o sábado só quando tem aulas) e os blocos com as células no lugar.
   * @param {string} [doTurno]  na folha de uma turma, o turno dela: fica primeiro, e o outro bloco só com os tempos usados
   */
  #semana(celulas, doTurno) {
    const doSabado = this.#horas.textos('manha');
    const dias = celulas.some((c) => c.dia === SABADO) ? SABADO : SABADO - 1;
    const ordem = doTurno ? [doTurno, ...TURNOS.filter((t) => t !== doTurno)] : TURNOS;
    const blocos = ordem.filter((t) => celulas.some((c) => c.bloco === t)).map((turno) => {
      // Um bloco da tarde ou da noite só tem a coluna do sábado quando lá há aulas (a folha de uma turma da noite)
      const colunas = celulas.some((c) => c.bloco === turno && c.dia === SABADO) ? SABADO : SABADO - 1;
      const linhas = Array.from({ length: TEMPOS_POR_DIA }, () => Array(colunas).fill(null));
      for (const c of celulas) {
        if (c.bloco !== turno) continue;
        const outraHora = c.dia === SABADO && turno !== 'manha' ? { hora: doSabado[c.tempo - 1] } : {};
        const cor = this.#cores.de(c.disciplina.nome);
        linhas[c.tempo - 1][c.dia - 1] = { linha1: c.linha1, linha2: c.linha2, curto: c.curto, ...(c.espaco && { espaco: c.espaco }), ...outraHora, ...(cor && { cor }) };
      }
      const horas = this.#horas.textos(turno);
      if (!doTurno || turno === doTurno) return { turno: NOMES[turno], horas, linhas };
      const usados = linhas.flatMap((l, i) => (l.some(Boolean) ? [i] : []));
      return { turno: NOMES[turno], horas: usados.map((i) => horas[i]), linhas: usados.map((i) => linhas[i]), tempos: usados.map((i) => i + 1) };
    });
    return { dias, blocos };
  }
}

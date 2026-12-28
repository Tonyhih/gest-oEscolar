import { regra } from '../partilhado/erros.js';

export const TEMPOS_POR_DIA = 6;
export const MAX_POR_DIA = 2;
export const SABADO = 6;
const DIAS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const semAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * As regras do horário (RF119). Sem SQL nem HTTP.
 *
 * Um «lugar» é a posição de uma aula na semana, de 0 a 35: seis dias (segunda a sábado) de seis tempos. O gerador corre
 * no browser; aqui confirma-se o resultado antes de o gravar, porque o que o browser envia não é de confiança.
 */
export class RegrasHorario {
  /**
   * O que a disciplina pede ao horário, pelo nome: a Matemática nunca acaba o dia da turma, a Física e a Química só se
   * não houver alternativa; a Educação Física fica melhor no princípio ou no fim.
   * @returns {{ fimDoDia: 'nunca'|'evitar'|'livre', extremos: boolean }}
   */
  static daDisciplina(nome) {
    const n = semAcentos(nome);
    return {
      fimDoDia: /^matematica\b/.test(n) ? 'nunca' : /^(fisica|quimica|fisico-quimica)\b/.test(n) ? 'evitar' : 'livre',
      extremos: /^educacao fisica\b/.test(n),
    };
  }

  static diaDoLugar(lugar) { return Math.floor(lugar / TEMPOS_POR_DIA) + 1; }
  static tempoDoLugar(lugar) { return (lugar % TEMPOS_POR_DIA) + 1; }
  static lugar(dia, tempo) { return (dia - 1) * TEMPOS_POR_DIA + tempo - 1; }

  static temSabado(turno, aulasAoSabado) { return aulasAoSabado || turno === 'noite'; }

  /** Uma disciplina entra no horário quando já tem professor e carga horária. */
  static entraNoHorario(disciplina) { return Boolean(disciplina.professor && disciplina.carga); }

  /**
   * Confirma o horário de todas as turmas e devolve as aulas a gravar.
   * @param {{ turmas: { id, designacao, turno, disciplinas: { id, nome, carga, professor }[] }[],
   *   horarios: { turma: string, disciplinas: { disciplina: string, lugares: number[] }[] }[],
   *   indisponiveis: Map<string, Set<number>>, aulasAoSabado: boolean }} dados
   * @returns {{ turma, turno, dia, tempo, disciplina, professor }[]}
   */
  static exigirValido({ turmas, horarios, indisponiveis, aulasAoSabado }) {
    const porTurma = new Map(horarios.map((h) => [h.turma, h.disciplinas]));
    if (porTurma.size !== horarios.length) throw regra('Há turmas repetidas no horário.');
    const conhecidas = new Set(turmas.map((t) => t.id));
    if (horarios.some((h) => !conhecidas.has(h.turma))) throw regra('Há turmas que não são deste ano lectivo. Actualize a página.');

    const ocupados = new Set();
    return turmas.flatMap((t) => {
      const aulas = RegrasHorario.#aulasDaTurma(t, porTurma.get(t.id) ?? [], aulasAoSabado);
      RegrasHorario.#exigirDiasValidos(t, aulas);
      for (const a of aulas) {
        if (indisponiveis.get(a.professor)?.has(a.dia)) {
          throw regra(`${t.designacao}: há uma aula de ${a.nome} num dia (${DIAS[a.dia]}) em que o professor não pode vir.`);
        }
        const hora = [a.professor, a.dia === SABADO ? 'manha' : t.turno, a.dia, a.tempo].join();
        if (ocupados.has(hora)) throw regra(`O professor de ${a.nome} da ${t.designacao} está em duas turmas ao mesmo tempo (${DIAS[a.dia]}, ${a.tempo}.º tempo).`);
        ocupados.add(hora);
      }
      return aulas.map(({ dia, tempo, disciplina, professor }) => ({ turma: t.id, turno: t.turno, dia, tempo, disciplina, professor }));
    });
  }

  /** As aulas da turma, com a carga de cada disciplina cumprida e só nos dias em que a turma tem aulas. */
  static #aulasDaTurma(t, recebidas, aulasAoSabado) {
    const lugares = new Map(recebidas.map((r) => [r.disciplina, r.lugares]));
    const esperadas = t.disciplinas.filter(RegrasHorario.entraNoHorario);
    const ids = new Set(esperadas.map((d) => d.id));
    if (lugares.size !== recebidas.length || recebidas.some((r) => !ids.has(r.disciplina))) {
      throw regra(`${t.designacao}: a distribuição mudou entretanto. Actualize a página e gere de novo.`);
    }
    return esperadas.flatMap((d) => {
      const l = lugares.get(d.id) ?? [];
      if (l.length !== d.carga) throw regra(`${t.designacao}: ${d.nome} tem ${l.length} tempos no horário e a carga horária é de ${d.carga}. Actualize a página e gere de novo.`);
      return l.map((lugar) => {
        const dia = RegrasHorario.diaDoLugar(lugar);
        if (dia === SABADO && !RegrasHorario.temSabado(t.turno, aulasAoSabado)) throw regra(`${t.designacao}: esta turma não tem aulas ao sábado.`);
        return { dia, tempo: RegrasHorario.tempoDoLugar(lugar), disciplina: d.id, professor: d.professor, nome: d.nome };
      });
    });
  }

  /** Em cada dia: uma aula por tempo, sem furos, no máximo dois tempos por disciplina e a Matemática nunca no fim. */
  static #exigirDiasValidos(t, aulas) {
    for (let dia = 1; dia <= SABADO; dia += 1) {
      const doDia = aulas.filter((a) => a.dia === dia).sort((a, b) => a.tempo - b.tempo);
      const onde = `${t.designacao}, ${DIAS[dia]}`;
      const porDisciplina = new Map();
      doDia.forEach((a, i) => {
        if (i && doDia[i - 1].tempo === a.tempo) throw regra(`${onde}: há duas aulas no ${a.tempo}.º tempo.`);
        if (a.tempo !== i + 1) throw regra(`${onde}: a turma tem um furo antes do ${a.tempo}.º tempo.`);
        const n = (porDisciplina.get(a.disciplina) ?? 0) + 1;
        if (n > MAX_POR_DIA) throw regra(`${onde}: ${a.nome} tem mais de ${MAX_POR_DIA} tempos no mesmo dia.`);
        porDisciplina.set(a.disciplina, n);
      });
      const ultima = doDia.at(-1);
      if (ultima && RegrasHorario.daDisciplina(ultima.nome).fimDoDia === 'nunca') throw regra(`${onde}: ${ultima.nome} não pode ficar no último tempo.`);
    }
  }
}

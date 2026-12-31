// Quem pode substituir um professor que falta (RF123). Sai só do horário: não grava nada.
import { LUGARES, TEMPOS, turnoOposto } from './problema.js';

const SABADO = 5;

/**
 * Para cada aula dos professores que faltam num dia, quem está livre nesse tempo. Primeiro quem já está na escola nesse
 * turno, depois quem dá a mesma disciplina e quem já conhece a turma. A sugestão nunca põe a mesma pessoa em duas turmas.
 * @param {{ turmas: object[], professores: { nome: string }[], livre: number[][] }} problema
 * @param {number[][]} grelha
 * @param {{ dia: number, ausentes: number[] }} opcoes  dia de 0 (segunda) a 5; índices dos professores
 * @returns {{ chave: string, turno: number, tempo: number, turma: string, disciplina: string, ausente: number,
 *   livres: { professor: number, naEscola: boolean, mesmaDisciplina: boolean, daTurma: boolean }[], sugestao: number }[]}
 *   livres por ordem de preferência; sugestao: o índice do professor, ou -1
 */
export function substituicoes({ turmas, professores, livre }, grelha, { dia, ausentes }) {
  const faltam = new Set(ausentes);
  const ocupados = new Set();                                  // «professor:turno:tempo»
  const presentes = new Set();                                 // «professor:turno»
  const ensina = professores.map(() => new Set());
  const aulas = [];
  turmas.forEach((t, i) => {
    t.disciplinas.forEach((d) => ensina[d.professor].add(d.nome));
    // Ao sábado todos têm aulas de manhã; nos outros dias, a turma também pode ter aulas no período oposto
    const periodos = dia === SABADO ? [[0, 0]] : [[t.turno, 0], [turnoOposto(t.turno), LUGARES]];
    for (const [turno, desde] of periodos) {
      for (let h = 0; h < TEMPOS; h += 1) {
        const d = t.disciplinas[grelha[i][desde + dia * TEMPOS + h]];
        if (!d) continue;
        ocupados.add(`${d.professor}:${turno}:${h}`);
        presentes.add(`${d.professor}:${turno}`);
        if (faltam.has(d.professor)) aulas.push({ turno, h, t, d });
      }
    }
  });
  const pontos = (l) => (l.naEscola ? 4 : 0) + (l.mesmaDisciplina ? 2 : 0) + (l.daTurma ? 1 : 0);
  const sugeridos = new Set();
  const vezes = professores.map(() => 0);
  return aulas.sort((a, b) => a.turno - b.turno || a.h - b.h).map(({ turno, h, t, d }) => {
    const livres = professores.flatMap((_, p) => (faltam.has(p) || !livre[p][dia] || ocupados.has(`${p}:${turno}:${h}`) ? [] : [{
      professor: p, naEscola: presentes.has(`${p}:${turno}`), mesmaDisciplina: ensina[p].has(d.nome), daTurma: t.disciplinas.some((x) => x.professor === p),
    }])).sort((a, b) => pontos(b) - pontos(a) || vezes[a.professor] - vezes[b.professor] || professores[a.professor].nome.localeCompare(professores[b.professor].nome, 'pt'));
    const sugestao = livres.find((l) => !sugeridos.has(`${l.professor}:${turno}:${h}`))?.professor ?? -1;
    if (sugestao >= 0) { sugeridos.add(`${sugestao}:${turno}:${h}`); vezes[sugestao] += 1; }
    return { chave: `${t.id}:${turno}:${h}`, turno, tempo: h + 1, turma: t.designacao, disciplina: d.nome, ausente: d.professor, livres, sugestao };
  });
}

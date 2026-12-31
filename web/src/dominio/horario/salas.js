// Duas turmas na mesma sala à mesma hora (RF122). Acontece sobretudo ao sábado: as turmas da noite vêm de manhã, para
// salas que outras turmas também usam. Também com as aulas no período oposto (a Educação Física não conta: não é na sala).
// Só avisa: o horário grava-se na mesma.
import { diaDe, horaDe } from './problema.js';

const chave = (sala) => (sala ?? '').trim().toLowerCase();
/** As horas em que a turma tem aulas na sala. */
const momentos = (turma, lugares) => lugares.flatMap((d, l) => (d < 0 || turma.disciplinas?.[d]?.oposto ? [] : [horaDe(turma, l)]));

/**
 * @param {{ turmas: { designacao: string, turno: number, sala?: string }[] }} problema
 * @returns {{ sala: string, turmas: number[], dias: number[] }[]}  dias de 0 (segunda) a 5; a turma a mudar é a última
 */
export function choquesDeSala({ turmas }, grelha) {
  const ocupacao = new Map();
  turmas.forEach((t, i) => {
    if (!chave(t.sala)) return;
    for (const m of momentos(t, grelha[i])) {
      const k = `${chave(t.sala)}|${m}`;
      ocupacao.set(k, [...(ocupacao.get(k) ?? []), i]);
    }
  });
  const choques = new Map();
  for (const [k, quem] of ocupacao) {
    if (quem.length < 2) continue;
    const dia = diaDe(Number(k.split('|').at(-1)));
    // Uma linha por par de turmas: com três na mesma sala, cada par resolve-se à parte
    quem.forEach((a, n) => quem.slice(n + 1).forEach((b) => {
      const par = [a, b].sort((x, y) => turmas[x].turno - turmas[y].turno || x - y);
      const c = choques.get(par.join()) ?? { sala: turmas[a].sala.trim(), turmas: par, dias: [] };
      if (!c.dias.includes(dia)) c.dias.push(dia);
      choques.set(par.join(), c);
    }));
  }
  return [...choques.values()].map((c) => ({ ...c, dias: c.dias.sort() }));
}

/** As salas da escola que nenhuma outra turma deste horário usa quando a turma tem aulas. */
export function salasLivres({ turmas }, grelha, indice) {
  const meus = new Set(momentos(turmas[indice], grelha[indice]));
  const nomes = new Map(turmas.filter((t) => chave(t.sala)).map((t) => [chave(t.sala), t.sala.trim()]));
  turmas.forEach((t, i) => {
    if (i !== indice && momentos(t, grelha[i]).some((m) => meus.has(m))) nomes.delete(chave(t.sala));
  });
  nomes.delete(chave(turmas[indice].sala));
  return [...nomes.values()].sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
}

/** As turmas com aulas ao sábado sem sala indicada: não se pode saber se chocam. */
export const semSalaAoSabado = ({ turmas }, grelha) => turmas.flatMap((t, i) => (!chave(t.sala) && grelha[i].slice(30, 36).some((d) => d >= 0) ? [i] : []));

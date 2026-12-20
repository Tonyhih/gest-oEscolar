// Excel da turma inteira (Corrigir notas, director): uma folha por disciplina, lida e gravada de uma vez.
// As regras das colunas são as da grelha de notas (NotasView): AV1–AV5 e as provas (NPP e NPT, ou CP1 e CP2 no
// técnico); no 3.º trimestre das classes de exame do ensino geral só há AV (MT = MAC). A PF (exame) fica de fora:
// grava-se na grelha da disciplina.
import { lerNota } from './formatar.js';

const semAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const txt = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

/** As colunas do trimestre para uma turma: { colunas, semProvas }. */
export function colunasDoTrimestre(avaliacao, trimestre) {
  const tecnico = Boolean(avaliacao?.tecnico);
  const semProvas = Boolean(avaliacao?.classeDeExame) && !tecnico && trimestre === 3;
  const provas = tecnico
    ? [{ campo: 'npp', nome: 'CP1', titulo: '1.ª prova do professor' }, { campo: 'npt', nome: 'CP2', titulo: '2.ª prova do professor' }]
    : [{ campo: 'npp', nome: 'NPP', titulo: 'Nota da prova do professor' }, { campo: 'npt', nome: 'NPT', titulo: 'Nota da prova trimestral' }];
  const acs = [1, 2, 3, 4, 5].map((k) => ({ campo: `ac${k}`, nome: `AV${k}`, titulo: `Avaliação contínua ${k}` }));
  return { colunas: [...acs, ...(semProvas ? [] : provas)], semProvas };
}

const valorDe = (l, campo) => (campo.startsWith('ac') ? l.ac?.[Number(campo.slice(2)) - 1] : l[campo]);

/** As linhas da grelha (resposta da API) com as notas em texto, pela ordem das colunas (como na grelha). */
export const linhasComTexto = (grelha, colunas) => (grelha ?? []).map((l) => ({ ...l, ed: colunas.map((c) => txt(valorDe(l, c.campo))) }));

/** O que mudou numa linha desde que veio da API. */
export const mudouLinha = (l, colunas) => colunas.some((c, k) => l.ed[k] !== txt(valorDe(l, c.campo)));

/**
 * O corpo da gravação de uma disciplina (o mesmo que a grelha envia): só as linhas que mudaram.
 * @returns {{ matricula: string, ac: (number|null)[], npp: number|null, npt: number|null }[]}
 */
export function corpoGravacao(linhas, colunas, semProvas) {
  const k = (campo) => colunas.findIndex((c) => c.campo === campo);
  const nota = (l, campo) => (k(campo) < 0 ? null : lerNota(l.ed[k(campo)]));
  return linhas.filter((l) => mudouLinha(l, colunas)).map((l) => ({
    matricula: l.matricula,
    ac: [1, 2, 3, 4, 5].map((n) => nota(l, `ac${n}`)),
    npp: semProvas ? null : nota(l, 'npp'),
    npt: semProvas ? null : nota(l, 'npt'),
  }));
}

/** Há alguma nota inválida (não é número ou fora da escala) nas linhas que mudaram? */
export function notasInvalidas(linhas, colunas, escala) {
  return linhas.filter((l) => mudouLinha(l, colunas)).some((l) => l.ed.some((v) => {
    const n = lerNota(v);
    return n !== null && (Number.isNaN(n) || n < 0 || n > escala);
  }));
}

/**
 * A disciplina de uma folha: pelo nome ou pela sigla escritos na folha («Disciplina: …»), senão pelo nome da
 * folha (a sigla, no modelo da turma).
 * @param {{ id: string, sigla: string, nome: string }[]} disciplinas
 */
export function disciplinaDaFolha(folha, meta, disciplinas) {
  const igual = (t) => (d) => [d.sigla, d.nome].some((x) => x && semAcentos(x) === semAcentos(t));
  if (meta?.disciplina) return disciplinas.find(igual(meta.disciplina)) ?? null;
  return disciplinas.find(igual(folha)) ?? null;
}

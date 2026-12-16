// Regras de apresentação do Mapa geral do professor (sem Vue, para se poderem testar).

export const ESTADOS_TRIMESTRE = {
  aberto: { texto: 'Aberto', descricao: 'Ainda se lançam notas', classe: 'text-bg-success' },
  fechado: { texto: 'Fechado', descricao: 'Não aceita notas', classe: 'text-bg-secondary' },
  publicado: { texto: 'Publicado', descricao: 'Pauta publicada', classe: 'text-bg-primary' },
};

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Situação de um aluno numa nota: positiva, negativa ou incompleta (sem nota). */
export function situacao(nota, minima) {
  const n = num(nota);
  if (n === null) return 'incompleta';
  return n < minima ? 'negativa' : 'positiva';
}

// No mapa geral a situação do aluno na disciplina diz-se «Apto» ou «N/Apto»
export const SITUACAO = {
  positiva: { texto: 'Apto', classe: 'text-success' },
  negativa: { texto: 'N/Apto', classe: 'text-danger' },
  incompleta: { texto: 'Incompleta', classe: 'text-body-secondary' },
};

/**
 * Nome da classificação final no mapa geral e na mini-pauta: CF (classificação final). Nas classes normais
 * do ensino geral a API chama-lhe MFD; o técnico mantém MF e as classes de exame CAP (com PF e CF).
 */
export const nomeClassificacao = (nomeMedia) => (!nomeMedia || nomeMedia === 'MFD' ? 'CF' : nomeMedia);

/** Contagens e média da turma numa lista de notas (as que faltam não entram na média). */
export function resumo(notas, minima) {
  const r = { positiva: 0, negativa: 0, incompleta: 0, total: notas.length, media: null };
  const validas = [];
  for (const v of notas) {
    r[situacao(v, minima)] += 1;
    if (num(v) !== null) validas.push(num(v));
  }
  if (validas.length) r.media = validas.reduce((s, v) => s + v, 0) / validas.length;
  return r;
}

/** Título do mapa aberto: «7.ª A – Manhã · 3.º trimestre» ou «… · Mini-pauta final». */
export function tituloMapa(turma, vista, trimestre) {
  const nome = turma?.designacao ?? '';
  return vista === 'final' ? `${nome} · Mini-pauta final` : `${nome} · ${trimestre}.º trimestre`;
}

/** O passo em que o ecrã está, a partir do endereço: turma → escolha → (trimestre →) mapa, ou a visão única. */
export function passo({ turma, vista, trimestre }) {
  if (!turma) return 'turma';
  if (vista === 'unica') return 'unica';
  if (vista === 'final') return 'mapa';
  if (vista === 'trimestral') return [1, 2, 3].includes(Number(trimestre)) ? 'mapa' : 'trimestre';
  return 'escolha';
}

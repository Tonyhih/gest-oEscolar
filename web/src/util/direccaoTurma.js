// Regras de apresentação do painel do director de turma (sem Vue, para se poderem testar).

export const SEPARADORES = [
  { id: 'resumo', texto: 'Resumo' },
  { id: 'notas', texto: 'Notas' },
  { id: 'faltas', texto: 'Faltas' },
  { id: 'alunos', texto: 'Alunos' },
  { id: 'conselho', texto: 'Conselho' },
];

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Percentagem inteira (ou null sem avaliados). */
export function percentagem(parte, total) {
  if (!total) return null;
  return Math.round((100 * parte) / total);
}

/** O que falta lançar no trimestre, por disciplina: «MAT (Adão) 1 · LP (Lurdes) 3». */
export function emFaltaTexto(lancamento) {
  return (lancamento?.disciplinas ?? []).filter((d) => d.emFalta > 0)
    .map((d) => `${d.sigla}${d.professor ? ` (${d.professor.split(/\s+/)[0]})` : ' (sem professor)'} ${d.emFalta}`)
    .join(' · ');
}

/**
 * Linha de estado do trimestre: publicado, pronto a publicar ou quantas notas faltam.
 * nivel: ok (verde), aviso (laranja) ou neutro.
 */
export function estadoLancamento(p) {
  if (!p?.lancamento) return { texto: 'Sem notas trimestrais (estágio)', nivel: 'neutro' };
  const n = p.trimestre;
  if (p.estado === 'publicado') return { texto: `${n}.º trimestre publicado`, nivel: 'ok' };
  if (p.lancamento.emFalta === 0 && p.lancamento.alunos > 0) return { texto: `${n}.º trimestre: tudo lançado, pronto a publicar`, nivel: 'ok' };
  return { texto: `${n}.º trimestre: ${plural(p.lancamento.emFalta, 'nota por lançar', 'notas por lançar')}`, nivel: 'aviso' };
}

/** Os avisos curtos do cartão da turma (Início e escolha da turma). */
export function resumoCurto(p) {
  if (!p) return [];
  const itens = [estadoLancamento(p)];
  if (p.faltas.porJustificar) itens.push({ texto: plural(p.faltas.porJustificar, 'falta por justificar', 'faltas por justificar'), nivel: 'aviso' });
  if (p.emRisco.length) itens.push({ texto: plural(p.emRisco.length, 'aluno em risco', 'alunos em risco'), nivel: 'perigo' });
  if (itens.length === 1 && itens[0].nivel === 'ok') itens.push({ texto: 'Sem faltas por justificar nem alunos em risco', nivel: 'ok' });
  return itens;
}

/** Tendência da média de uma disciplina entre o trimestre anterior e o actual. */
export function tendencia(trimestres, n) {
  const actual = trimestres.find((t) => t.numero === n)?.media;
  const anterior = trimestres.find((t) => t.numero === n - 1)?.media;
  if (actual === null || actual === undefined || anterior === null || anterior === undefined) return null;
  const d = Math.round((actual - anterior) * 10) / 10;
  if (Math.abs(d) < 0.5) return { sinal: '=', diferenca: d, classe: 'text-body-secondary' };
  return d > 0 ? { sinal: '▲', diferenca: d, classe: 'text-success' } : { sinal: '▼', diferenca: d, classe: 'text-danger' };
}

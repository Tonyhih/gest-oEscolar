// Quadro de honra: os períodos que se podem escolher e os textos do cartão.

/** Os três trimestres e o ano lectivo (os valores são os que a API aceita em ?periodo=). */
export const PERIODOS_QUADRO = [
  { valor: '1', texto: '1.º T' },
  { valor: '2', texto: '2.º T' },
  { valor: '3', texto: '3.º T' },
  { valor: 'ano', texto: 'Ano' },
];

/** «1.º trimestre», «ano lectivo». */
export function textoPeriodo(periodo) {
  if (periodo === 'ano') return 'ano lectivo';
  return ['1', '2', '3'].includes(String(periodo)) ? `${periodo}.º trimestre` : 'trimestre';
}

/** Texto do cartão vazio; no portal, lembra que só contam as notas publicadas. */
export function textoVazioQuadro(periodo, { portal = false } = {}) {
  const base = `Ainda não há alunos com média de 15 ou mais no ${textoPeriodo(periodo)}.`;
  return portal ? `${base} Só contam as notas já publicadas pela escola.` : base;
}

/**
 * Médias do certificado de fim de ciclo. As notas finais de cada classe vêm da vista v_resultados_disciplina
 * (ou do histórico escolar, para as classes feitas noutro sítio); aqui fica só a regra que junta as classes,
 * que antes estava escrita em services/documentos.js (F0.9).
 *
 *   Média de cada disciplina: média das notas finais das classes em que existe, arredondada à unidade.
 *   Média geral: média das médias das disciplinas, arredondada à unidade.
 *   Técnico-profissional: a média geral é a Média Anual (MA); a Classificação Final do Curso é
 *   (4 × MA + PAP + NEC) / 6, arredondada à unidade.
 *
 * O arredondamento corta primeiro ao cêntimo e depois arredonda à unidade, como sempre se fez nos certificados.
 */
export const arredondarNota = (x) => Math.round(Math.round(x * 100) / 100);

/** Média de uma lista de notas (números ou textos do numeric), arredondada à unidade. */
export const mediaArredondada = (valores) => arredondarNota(valores.reduce((s, v) => s + Number(v), 0) / valores.length);

/** Nota de estágio ou de PAP arredondada à unidade; em falta fica null. */
export const notaArredondadaOuNula = (v) => (v === null || v === undefined ? null : arredondarNota(Number(v)));

/** Classificação Final do Curso no técnico-profissional; null se faltar alguma das três notas. */
export function classificacaoFinalCurso({ ma, pap, nec }) {
  return ma !== null && pap !== null && nec !== null ? arredondarNota((4 * ma + pap + nec) / 6) : null;
}

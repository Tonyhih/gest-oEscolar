/**
 * Médias do certificado de fim de ciclo. As notas finais de cada classe vêm da vista v_resultados_disciplina
 * (ou do histórico escolar, para as classes feitas noutro sítio); aqui fica só a regra que junta as classes,
 * que antes estava escrita em services/documentos.js (F0.9).
 *
 *   Média de cada disciplina: média das notas finais das classes em que existe, arredondada à unidade.
 *   Média geral: média das médias das disciplinas, arredondada à unidade.
 *   Técnico-profissional: a média geral é a Média Anual (MA), que o modelo oficial chama Média por Plano
 *   Curricular (PC); a Classificação Final do Curso é, à escolha da escola (decisão de 22/12/2026), a do modelo
 *   oficial (DE 479/18), (2 × PC + PAP) / 3, ou (4 × MA + PAP + NEC) / 6, arredondada à unidade.
 *
 * O arredondamento corta primeiro ao cêntimo e depois arredonda à unidade, como sempre se fez nos certificados.
 */
export const arredondarNota = (x) => Math.round(Math.round(x * 100) / 100);

/** Média de uma lista de notas (números ou textos do numeric), arredondada à unidade. */
export const mediaArredondada = (valores) => arredondarNota(valores.reduce((s, v) => s + Number(v), 0) / valores.length);

/** Nota de estágio ou de PAP arredondada à unidade; em falta fica null. */
export const notaArredondadaOuNula = (v) => (v === null || v === undefined ? null : arredondarNota(Number(v)));

/** As notas que cada fórmula da Classificação Final do Curso usa. */
export const NOTAS_DA_FORMULA = Object.freeze({ '2pc_pap': Object.freeze(['ma', 'pap']), '4ma_pap_nec': Object.freeze(['ma', 'pap', 'nec']) });

/**
 * Classificação Final do Curso no técnico-profissional; null se faltar alguma das notas que a fórmula usa.
 * Sem fórmula, (4 × MA + PAP + NEC) / 6, como sempre se fez no PJschool.
 */
export function classificacaoFinalCurso({ ma, pap, nec }, formula = '4ma_pap_nec') {
  if (!NOTAS_DA_FORMULA[formula]) throw new TypeError(`Fórmula desconhecida: ${formula}`);
  if (formula === '2pc_pap') return ma !== null && pap !== null ? arredondarNota((2 * ma + pap) / 3) : null;
  return ma !== null && pap !== null && nec !== null ? arredondarNota((4 * ma + pap + nec) / 6) : null;
}

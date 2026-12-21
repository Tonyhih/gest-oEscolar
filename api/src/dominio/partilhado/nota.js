/** Número com vírgula decimal: 9.5 → "9,5"; 12 → "12" (vazio para null). */
export const formatarNota = (v, casas = 1) => {
  if (v === null || v === undefined) return '';
  const n = Math.round(Number(v) * 10 ** casas) / 10 ** casas;
  return String(n).replace('.', ',');
};

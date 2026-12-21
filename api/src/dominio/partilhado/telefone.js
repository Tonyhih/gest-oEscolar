/**
 * (Domínio partilhado desde a F1.2: o Encarregado usa-o.)
 * Número de telemóvel normalizado: só dígitos, com o indicativo do país.
 *   '+244 923 456 789' → '244923456789'   '923456789' → '244923456789'   '00351912345678' → '351912345678'
 * É a mesma regra da coluna encarregados.telefone_normalizado (migração 013).
 */
export function normalizarTelefone(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (/^9\d{8}$/.test(d)) return `244${d}`;
  if (d.startsWith('00')) return d.slice(2);
  return d;
}

/** Um número utilizável para entrar: entre 9 e 15 dígitos depois de normalizado. */
export const telefoneValido = (texto) => /^\d{9,15}$/.test(normalizarTelefone(texto));

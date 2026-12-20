// Acesso restrito do administrador da plataforma: verificação do código de acesso antes de o enviar.

export const MIN_CODIGO = 6;
export const MAX_CODIGO = 64;

/** Problema do código novo (null se estiver bem). */
export function problemaCodigoAcesso(codigo, repetir) {
  const c = String(codigo ?? '');
  if (c.length < MIN_CODIGO) return `O código de acesso tem de ter pelo menos ${MIN_CODIGO} caracteres.`;
  if (c.length > MAX_CODIGO) return `O código de acesso pode ter até ${MAX_CODIGO} caracteres.`;
  if (c !== String(repetir ?? '')) return 'Os dois códigos não são iguais.';
  return null;
}

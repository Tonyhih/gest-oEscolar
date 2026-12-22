// Página pública de verificação dos documentos (decisão 7): o código como se escreve.

/** «abcd efgh jkmn» → «ABCD-EFGH-JKMN»; null se não tiver 12 letras e algarismos. */
export function normalizarCodigo(texto) {
  const limpo = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return limpo.length === 12 ? `${limpo.slice(0, 4)}-${limpo.slice(4, 8)}-${limpo.slice(8)}` : null;
}

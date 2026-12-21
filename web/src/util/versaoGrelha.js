// Conflito de versão na grelha de notas (F0.10): a versão que a pessoa conhece é o maior actualizadoEm das
// linhas (texto ISO em UTC, que se ordena como texto). Vai no pedido de gravação; se outra pessoa gravou depois,
// o servidor responde 409 CONFLITO_VERSAO e a pessoa escolhe recarregar ou gravar por cima.
export const CONFLITO_VERSAO = 'CONFLITO_VERSAO';

/** O maior actualizadoEm das linhas da grelha, ou null se ainda não há notas. */
export function versaoDaGrelha(linhas) {
  return (linhas ?? []).map((l) => l.actualizadoEm).filter(Boolean).sort().at(-1) ?? null;
}

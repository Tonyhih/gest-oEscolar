import { reactive } from 'vue';

/** Estado da ligação e da fila de envios, mostrado no aviso do topo (EstadoLigacao.vue). */
export const ligacao = reactive({
  /** O último pedido falhou por falta de rede */
  semLigacao: typeof navigator !== 'undefined' && navigator.onLine === false,
  /** Data (ms) dos dados guardados mais antigos mostrados desde que a rede caiu */
  dadosDe: null,
  /** Registos por enviar e, desses, os que o servidor recusou */
  pendentes: 0,
  comErro: 0,
  aEnviar: false,
  /** Quantos registos foram enviados na última sincronização (para a mensagem de confirmação) */
  enviados: 0,
});

export function marcarSemLigacao(em) {
  ligacao.semLigacao = true;
  if (em && (!ligacao.dadosDe || em < ligacao.dadosDe)) ligacao.dadosDe = em;
}

export function marcarComLigacao() {
  const voltou = ligacao.semLigacao;
  ligacao.semLigacao = false;
  ligacao.dadosDe = null;
  if (voltou && typeof window !== 'undefined') window.dispatchEvent(new Event('pjschool:ligacao'));
}

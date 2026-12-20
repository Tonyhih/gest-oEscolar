import { ref } from 'vue';
import { estadoInstalacao, aoMudarInstalacao, pedidoUsado } from '@/util/instalacao.js';

// «Instalar como aplicação»: o evento beforeinstallprompt é apanhado logo ao carregar a página (util/instalacao.js,
// chamado no main.js), mesmo na página inicial pública; aqui fica em refs para os componentes.
const pedidoInstalacao = ref(estadoInstalacao().pedido);
const instalada = ref(estadoInstalacao().instalada);
aoMudarInstalacao((e) => { pedidoInstalacao.value = e.pedido; instalada.value = e.instalada; });

/** Sistema do aparelho, para mostrar os passos certos quando o navegador não oferece o botão. */
export function sistemaDoAparelho(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'computador';
}

export function useInstalar() {
  async function instalar() {
    const e = pedidoInstalacao.value;
    if (!e) return false;
    e.prompt();
    const { outcome } = await e.userChoice;
    pedidoUsado(outcome === 'accepted');
    return outcome === 'accepted';
  }
  return { podeInstalar: pedidoInstalacao, instalada, instalar, sistema: sistemaDoAparelho() };
}

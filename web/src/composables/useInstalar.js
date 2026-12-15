import { ref } from 'vue';

// «Instalar como aplicação»: o Chrome/Edge (Android e computador) avisam com beforeinstallprompt.
// O evento chega cedo, por isso é apanhado logo ao carregar a aplicação (ver main.js).
const pedidoInstalacao = ref(null);
const instalada = ref(false);

export function escutarInstalacao() {
  if (typeof window === 'undefined') return;
  instalada.value = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalacao.value = e;
  });
  window.addEventListener('appinstalled', () => {
    instalada.value = true;
    pedidoInstalacao.value = null;
  });
}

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
    pedidoInstalacao.value = null;
    if (outcome === 'accepted') instalada.value = true;
    return outcome === 'accepted';
  }
  return { podeInstalar: pedidoInstalacao, instalada, instalar, sistema: sistemaDoAparelho() };
}

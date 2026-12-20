// «Instalar como aplicação»: o Chrome/Edge (Android e computador) avisam com beforeinstallprompt.
// O evento chega cedo, muitas vezes ainda na página inicial pública, antes de a aplicação (Vue) carregar.
// Por isso é apanhado aqui, sem Vue, logo no main.js; o composable useInstalar lê-o depois.

let pedido = null;
let instalada = false;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((f) => f({ pedido, instalada }));

export function apanharInstalacao(janela = globalThis.window) {
  if (!janela) return;
  instalada = janela.matchMedia?.('(display-mode: standalone)').matches || janela.navigator?.standalone === true;
  janela.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e;
    avisar();
  });
  janela.addEventListener('appinstalled', () => {
    instalada = true;
    pedido = null;
    avisar();
  });
  avisar();
}

export const estadoInstalacao = () => ({ pedido, instalada });

/** Chama `f` sempre que o pedido ou o estado de instalação mudam. */
export function aoMudarInstalacao(f) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

/** Depois de usar o pedido (aceite ou recusado), o navegador não deixa usá-lo outra vez. */
export function pedidoUsado(aceite) {
  pedido = null;
  if (aceite) instalada = true;
  avisar();
}

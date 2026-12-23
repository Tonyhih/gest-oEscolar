import { apanharInstalacao } from './util/instalacao.js';
import { esperarPelaAplicacao } from './paginaInicial.js';
import { ligarBotaoInstalar } from './publico/botaoInstalar.js';
import { pareceBrowserAntigo, prepararBrowser } from './util/compatibilidade.js';
import { ligarTextoSemGap, marcarFaltaDeGapFlex } from './util/gapFlex.js';

// Chrome 64–83 e iOS 12 a 14.0: margens no lugar do «gap» em flex (util/gapFlex.js)
marcarFaltaDeGapFlex();
// Para o e2e (e2e/aparelhos.cjs): liga as margens num browser que tem gap, depois de o desligar à mão
window.pjschoolSemGapFlex = () => { document.documentElement.classList.add('sem-gap-flex'); ligarTextoSemGap(); };

// O pedido «Instalar como aplicação» chega cedo, muitas vezes ainda na página inicial pública
apanharInstalacao();
// Botão «Instalar PJschool» da página inicial pública
ligarBotaoInstalar();

// Página inicial pública ou aplicação: a aplicação (Vue, Bootstrap) só se descarrega quando é precisa,
// para a página pública abrir depressa no telemóvel (ver paginaInicial.js).
// Num browser antigo, carrega primeiro as funções que lhe faltam (util/compatibilidade.js)
esperarPelaAplicacao(() => prepararBrowser().then(() => import('./arranque.js')).then((m) => m.iniciarAplicacao())
  .catch((e) => { if (pareceBrowserAntigo(e)) window.pjschoolBrowserAntigo?.(); else throw e; }));

// A aplicação abre sem internet: o service worker guarda os ficheiros da aplicação (só na versão publicada)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null);
    if (!reg) return;
    // Pede ao browser para não apagar sozinho o que a aplicação guardou (o iPhone apaga-o quando falta espaço)
    navigator.storage?.persist?.().catch(() => {});
    // Versão nova já descarregada: o aviso do topo oferece «Actualizar» (senão entra na próxima abertura)
    // Fica também em window.pjschoolVersaoNova: a aplicação pode carregar depois deste aviso (página inicial pública)
    const avisar = (w) => { window.pjschoolVersaoNova = w; window.dispatchEvent(new CustomEvent('pjschool:versao-nova', { detail: w })); };
    if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) avisar(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (window.pjschoolActualizar) window.location.reload();
  });
}

// O main.js correu: daqui em diante, um erro de JavaScript já não quer dizer que o browser é antigo demais (index.html)
window.pjschoolArrancou = true;

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'bootstrap/dist/css/bootstrap.min.css';
// Letras servidas pela própria aplicação (sem pedidos a terceiros)
import '@fontsource-variable/inter/wght.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import 'bootstrap/js/dist/collapse';
import './estilos.css';
import App from './App.vue';
import { criarRouter } from './router/index.js';
import { useAutenticacao, ligarSessao, vigiarBloqueio } from './stores/autenticacao.js';
import { escutarInstalacao } from './composables/useInstalar.js';
import { ligarSincronizacao } from './offline/fila.js';
import { prepararSemRede } from './offline/preparar.js';
import { ligacao } from './offline/estado.js';
import { api, enviarSaidasPendentes } from './api/cliente.js';

escutarInstalacao();

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);

const auth = useAutenticacao(pinia);
const router = criarRouter(auth);
ligarSessao(auth, router);
vigiarBloqueio(auth, router);
app.use(router);

// O perfil é carregado antes de montar a aplicação (a guarda chama auth.iniciar()).
router.isReady().then(() => {
  app.mount('#app');
  // Modo sem internet: envia o que ficou por enviar, guarda as listas e renova a sessão quando há rede
  ligarSincronizacao();
  const comRede = () => {
    enviarSaidasPendentes().catch(() => {});
    if (!auth.token) return;
    if (ligacao.semLigacao) api.get('/auth/eu').catch(() => {}); // tira o aviso «Sem internet» se a rede voltou
    auth.renovar();
    prepararSemRede(auth);
  };
  comRede();
  window.addEventListener('pjschool:sessao', () => setTimeout(comRede, 1500));
  window.addEventListener('online', comRede);
  setInterval(comRede, 30 * 60 * 1000);
});

// A aplicação abre sem internet: o service worker guarda os ficheiros da aplicação (só na versão publicada)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null);
    if (!reg) return;
    // Versão nova já descarregada: o aviso do topo oferece «Actualizar» (senão entra na próxima abertura)
    const avisar = (w) => window.dispatchEvent(new CustomEvent('pjschool:versao-nova', { detail: w }));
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

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'bootstrap/dist/css/bootstrap.min.css';
// Letras servidas pela própria aplicação (sem pedidos a terceiros)
import '@fontsource-variable/inter/wght.css';
import 'bootstrap/js/dist/collapse';
import './estilos.css';
import App from './App.vue';
import { criarRouter } from './router/index.js';
import { useAutenticacao, ligarSessao, vigiarBloqueio } from './stores/autenticacao.js';
import { ligarSincronizacao } from './offline/fila.js';
import { prepararSemRede } from './offline/preparar.js';
import { ligacao } from './offline/estado.js';
import { api, enviarSaidasPendentes } from './api/cliente.js';

/** Aplicação (Vue): carregada pelo main.js só quando é precisa (ver paginaInicial.js). */
export function iniciarAplicacao() {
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
}

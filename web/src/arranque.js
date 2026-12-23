import { createApp } from 'vue';
import { createPinia } from 'pinia';
import 'bootstrap/dist/css/bootstrap.min.css';
// Letras servidas pela própria aplicação (sem pedidos a terceiros)
import '@fontsource-variable/inter/wght.css';
import './estilos.css';
import './gapFlex.css';
import App from './App.vue';
import { criarRouter } from './router/index.js';
import { useAutenticacao, ligarSessao, vigiarBloqueio } from './stores/autenticacao.js';
import { ligarSincronizacao } from './offline/fila.js';
import { prepararSemRede } from './offline/preparar.js';
import { pedirArmazenamentoPersistente } from './offline/persistente.js';
import { esquecerRedeLenta, ligacao } from './offline/estado.js';
import { apagarRespostasAntigasDeTodos } from './offline/armazem.js';
import { contarFila } from './offline/fila.js';
import { ouvirEnvioEmSegundoPlano, pedirEnvioEmSegundoPlano } from './offline/segundoPlano.js';
import { api, BASE_API, enviarSaidasPendentes } from './api/cliente.js';
import { plataforma } from './api/recursos/plataforma.js';
import { contarAparelhoHoje } from './util/aparelho.js';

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
  // O aviso «rede lenta» é sobre a página que estava aberta
  router.afterEach(() => esquecerRedeLenta());

  // O perfil é carregado antes de montar a aplicação (a guarda chama auth.iniciar()).
  router.isReady().then(() => {
    app.mount('#app');
    // Modo sem internet: envia o que ficou por enviar, guarda as listas e renova a sessão quando há rede
    ligarSincronizacao();
    // Android: com registos por enviar, o service worker envia-os quando a rede voltar, mesmo com a aplicação fechada
    const emSegundoPlano = () => {
      if (auth.token) pedirEnvioEmSegundoPlano({ uid: auth.uid, token: auth.token, base: BASE_API }).catch(() => {});
    };
    ouvirEnvioEmSegundoPlano(async (enviados) => {
      await contarFila().catch(() => {});
      if (enviados) {
        ligacao.enviados = enviados;
        window.dispatchEvent(new CustomEvent('pjschool:sincronizado', { detail: { enviados } }));
      }
    });
    const comRede = () => {
      enviarSaidasPendentes().catch(() => {});
      if (!auth.token) return;
      if (ligacao.semLigacao) api.get('/auth/eu').catch(() => {}); // tira o aviso «Sem internet» se a rede voltou
      // Com a sessão renovada, o service worker passa a usar o token novo
      Promise.resolve(auth.renovar()).finally(emSegundoPlano);
      prepararSemRede(auth);
      // Dados com mais de 30 dias saem do telemóvel (a preparação guarda os actuais)
      apagarRespostasAntigasDeTodos().catch(() => {});
      // Que o telemóvel não apague a cópia da aplicação nem os registos por enviar
      pedirArmazenamentoPersistente().catch(() => {});
    };
    comRede();
    // Mesmo sem sessão nem rede: o que foi consultado há mais de 30 dias sai do aparelho
    apagarRespostasAntigasDeTodos().catch(() => {});
    window.addEventListener('pjschool:sessao', () => setTimeout(comRede, 1500));
    window.addEventListener('online', comRede);
    // Um registo ficou guardado sem rede: é agora que mais importa que o telemóvel não o apague
    window.addEventListener('pjschool:fila', () => { pedirArmazenamentoPersistente().catch(() => {}); emSegundoPlano(); });
    setInterval(comRede, 30 * 60 * 1000);
    // Estatística anónima dos browsers (uma vez por dia, sem dados da pessoa): depois de a página estar pronta
    setTimeout(() => contarAparelhoHoje({ enviar: (dados) => plataforma.contarAparelho(dados, { fila: false }) }).catch(() => {}), 5000);
  });
}

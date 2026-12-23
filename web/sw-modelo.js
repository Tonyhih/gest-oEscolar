/* Service worker do PJschool (gerado no build a partir de web/sw-modelo.js: não editar o dist/sw.js). O build converte-o
 * para os browsers que a aplicação suporta (Chrome 64, iOS 12): sem isso, o «??» impedia-o de se instalar no iOS 12 e 13.
 * Guarda todos os ficheiros desta versão da aplicação para ela abrir sem internet. Os dados (alunos,
 * notas, pagamentos…) não passam por aqui: ficam no IndexedDB, por utilizador (src/offline/).
 * Uma versão nova instala-se em segundo plano e entra quando a aplicação é fechada e aberta de novo,
 * ou logo, quando a pessoa toca em «Actualizar» (mensagem ACTUALIZAR).
 *
 * Sem internet, a aplicação tem de abrir mesmo que o telemóvel tenha perdido parte do que estava guardado (o iPhone
 * pode apagar a cache de uma aplicação do ecrã principal, ou cortar a instalação a meio). Por isso:
 *  - a instalação guarda os ficheiros um a um e só falha se faltar a própria página da aplicação;
 *  - cada ficheiro da aplicação que vem da rede fica também guardado, e a cada abertura com rede guardam-se os
 *    ficheiros desta versão que faltem (a cache volta a encher-se sozinha);
 *  - sem um ficheiro na cache desta versão, serve o de uma versão anterior que ainda lá esteja;
 *  - as versões antigas só se apagam quando a nova tem a página guardada. */
const VERSAO = '__VERSAO__';
const FICHEIROS = __FICHEIROS__;
// Os polyfills (src/polyfills.js) só fazem falta aos browsers antigos: só esses os guardam ao instalar
const FICHEIROS_ANTIGOS = __FICHEIROS_ANTIGOS__;
const CACHE = `pjschool-app-${VERSAO}`;
const PREFIXO = 'pjschool-app-';
const BASE = new URL('./', self.location);
const PAGINA = new URL('./', BASE).href;

/** Ficheiro guardado que responde a uma navegação: a página pública dessa pasta, se existir, senão a aplicação ('./'). */
function paginaDaNavegacao(caminho) {
  const relativo = caminho.startsWith(BASE.pathname) ? caminho.slice(BASE.pathname.length) : '';
  if (!relativo) return './';
  const candidatos = relativo.endsWith('/') ? [`${relativo}index.html`] : [relativo, `${relativo}/index.html`];
  return candidatos.find((c) => c.endsWith('index.html') && FICHEIROS.includes(c)) ?? './';
}

/** Ícones e logótipos pedidos com «?v=2» (para a Cloudflare servir a versão nova) são o mesmo ficheiro guardado. */
const soVersaoNaQuery = (url) => /^\?v=\d+$/.test(url.search);

/** Procura na cache desta versão e, se não estiver lá, em qualquer versão do PJschool que ainda esteja guardada. */
async function daCache(pedido, opcoes = {}) {
  const ops = { ignoreVary: true, ...opcoes };
  const daVersao = await (await caches.open(CACHE)).match(pedido, ops);
  if (daVersao) return daVersao;
  for (const nome of (await caches.keys()).filter((n) => n.startsWith(PREFIXO) && n !== CACHE)) {
    const r = await (await caches.open(nome)).match(pedido, ops);
    if (r) return r;
  }
  return undefined;
}

/** Vai à rede e, se a resposta for boa, guarda-a na cache desta versão (para a próxima vez sem internet). */
async function daRede(pedido, chave = pedido) {
  const r = await fetch(pedido);
  if (r.ok && r.type === 'basic' && !r.redirected) {
    const copia = r.clone();
    caches.open(CACHE).then((c) => c.put(chave, copia)).catch(() => {});
  }
  return r;
}

/** Guarda um ficheiro desta versão (pedido à rede sem passar pela cache HTTP). */
async function guardar(c, f) {
  const endereco = new URL(f, BASE).href;
  const r = await fetch(new Request(endereco, { cache: 'reload' }));
  if (!r.ok || r.redirected) throw new Error(`${f}: ${r.status}`);
  await c.put(endereco, r);
}

// Que funções faltam a este motor (o mesmo da página): o código de src/util/funcoesEmFalta.js entra no lugar da linha seguinte.
/* __FUNCOES_EM_FALTA__ */
const PARA_GUARDAR = faltamFuncoes(self) ? FICHEIROS.concat(FICHEIROS_ANTIGOS) : FICHEIROS;

/** Promise.allSettled (falta no iOS 12, onde este service worker também tem de se instalar). */
const todosAcabados = (promessas) => Promise.all(promessas.map((p) => p.then(
  (value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }))));

/** Guarda os ficheiros desta versão que faltam na cache (sem rede, falha em silêncio e tenta na próxima abertura). */
let aCompletar = null;
function completarCache() {
  if (!aCompletar) {
    aCompletar = (async () => {
      const c = await caches.open(CACHE);
      const faltam = [];
      for (const f of PARA_GUARDAR) if (!(await c.match(new URL(f, BASE).href, { ignoreVary: true }))) faltam.push(f);
      await todosAcabados(faltam.map((f) => guardar(c, f)));
    })().finally(() => { aCompletar = null; });
  }
  return aCompletar;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const resultados = await todosAcabados(PARA_GUARDAR.map((f) => guardar(c, f)));
    // Sem a página da aplicação não há nada para abrir: esta versão não se instala (fica a anterior)
    if (resultados[PARA_GUARDAR.indexOf('./')]?.status !== 'fulfilled') throw new Error('sw: a página da aplicação não ficou guardada');
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // As versões antigas só se apagam se esta tiver a página guardada (senão ficam, para abrir sem internet)
    if (await (await caches.open(CACHE)).match(PAGINA, { ignoreVary: true })) {
      const antigas = (await caches.keys()).filter((n) => n.startsWith(PREFIXO) && n !== CACHE);
      await Promise.all(antigas.map((n) => caches.delete(n)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'ACTUALIZAR') self.skipWaiting(); });

// ---------------------------------------------------------------- Envio da fila com a aplicação fechada (Android)
// O código de envio (src/offline/envioFila.js) é juntado a este ficheiro no build, no lugar da linha seguinte.
/* __ENVIO_FILA__ */
self.addEventListener('sync', (e) => {
  if (e.tag !== ETIQUETA_SYNC) return;
  e.waitUntil((async () => {
    const bd = await abrirArmazem(indexedDB);
    try {
      const enviados = await enviarFilaGuardada(bd, fetch);
      // As janelas abertas actualizam o aviso «por enviar»
      for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ tipo: 'pjschool:fila-enviada', enviados });
    } finally {
      bd.close();
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  const url = new URL(pedido.url);
  // Só os ficheiros da própria aplicação: a API (noutro domínio, ou em /api/ no mesmo, na VPS) não passa
  // pelo service worker
  if (pedido.method !== 'GET' || url.origin !== self.location.origin || /\/api\/v\d+\//.test(url.pathname)) return;
  if (pedido.mode === 'navigate') {
    // A página é sempre a desta versão. As rotas da aplicação usam #, por isso é o index.html, excepto nas páginas
    // públicas que têm o seu próprio index.html (por exemplo /funcionalidades/matriculas/). Sem essa página
    // guardada, abre a aplicação; sem nada guardado, vai à rede (e guarda o que vier)
    const pagina = new URL(paginaDaNavegacao(url.pathname), BASE).href;
    e.respondWith((async () => (await daCache(pagina))
      ?? (pagina === PAGINA ? undefined : await daCache(PAGINA))
      ?? daRede(pedido, pagina))());
    e.waitUntil(completarCache().catch(() => {}));
    return;
  }
  e.respondWith((async () => (await daCache(pedido))
    ?? (soVersaoNaQuery(url) ? await daCache(url.origin + url.pathname) : undefined)
    ?? daRede(pedido))());
});

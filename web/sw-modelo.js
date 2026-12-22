/* Service worker do PJschool (gerado no build a partir de web/sw-modelo.js: não editar o dist/sw.js).
 * Guarda todos os ficheiros desta versão da aplicação para ela abrir sem internet. Os dados (alunos,
 * notas, pagamentos…) não passam por aqui: ficam no IndexedDB, por utilizador (src/offline/).
 * Uma versão nova instala-se em segundo plano e entra quando a aplicação é fechada e aberta de novo,
 * ou logo, quando a pessoa toca em «Actualizar» (mensagem ACTUALIZAR).
 *
 * Sem internet, a aplicação tem de abrir mesmo que o telemóvel tenha perdido parte do que estava guardado (o iPhone
 * pode apagar a cache de uma aplicação do ecrã principal, ou cortar a instalação a meio). Por isso:
 *  - a instalação guarda os ficheiros um a um e só falha se faltar a própria página da aplicação;
 *  - cada ficheiro da aplicação que vem da rede fica também guardado (a cache volta a encher-se com o uso);
 *  - sem um ficheiro na cache desta versão, serve o de uma versão anterior que ainda lá esteja;
 *  - as versões antigas só se apagam quando a nova tem a página guardada. */
const VERSAO = '__VERSAO__';
const FICHEIROS = __FICHEIROS__;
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

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const resultados = await Promise.allSettled(FICHEIROS.map(async (f) => {
      const endereco = new URL(f, BASE).href;
      const r = await fetch(new Request(endereco, { cache: 'reload' }));
      if (!r.ok || r.redirected) throw new Error(`${f}: ${r.status}`);
      await c.put(endereco, r);
    }));
    // Sem a página da aplicação não há nada para abrir: esta versão não se instala (fica a anterior)
    if (resultados[FICHEIROS.indexOf('./')]?.status !== 'fulfilled') throw new Error('sw: a página da aplicação não ficou guardada');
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
    return;
  }
  e.respondWith((async () => (await daCache(pedido))
    ?? (soVersaoNaQuery(url) ? await daCache(url.origin + url.pathname) : undefined)
    ?? daRede(pedido))());
});

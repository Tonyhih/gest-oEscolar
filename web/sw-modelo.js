/* Service worker do PJschool (gerado no build a partir de web/sw-modelo.js: não editar o dist/sw.js).
 * Guarda todos os ficheiros desta versão da aplicação para ela abrir sem internet. Os dados (alunos,
 * notas, pagamentos…) não passam por aqui: ficam no IndexedDB, por utilizador (src/offline/).
 * Uma versão nova instala-se em segundo plano e entra quando a aplicação é fechada e aberta de novo,
 * ou logo, quando a pessoa toca em «Actualizar» (mensagem ACTUALIZAR). */
const VERSAO = '__VERSAO__';
const FICHEIROS = __FICHEIROS__;
const CACHE = `pjschool-app-${VERSAO}`;
const BASE = new URL('./', self.location);

/** Ficheiro guardado que responde a uma navegação: a página pública dessa pasta, se existir, senão a aplicação ('./'). */
function paginaDaNavegacao(caminho) {
  const relativo = caminho.startsWith(BASE.pathname) ? caminho.slice(BASE.pathname.length) : '';
  if (!relativo) return './';
  const candidatos = relativo.endsWith('/') ? [`${relativo}index.html`] : [relativo, `${relativo}/index.html`];
  return candidatos.find((c) => c.endsWith('index.html') && FICHEIROS.includes(c)) ?? './';
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHEIROS.map((f) => new Request(new URL(f, BASE), { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('pjschool-app-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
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
    // públicas que têm o seu próprio index.html (por exemplo /funcionalidades/matriculas/)
    const pagina = paginaDaNavegacao(url.pathname);
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(new URL(pagina, BASE), { ignoreVary: true })) ?? fetch(pedido)));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(pedido, { ignoreVary: true })) ?? fetch(pedido)));
});

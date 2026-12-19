// Substitui o service worker da versão antiga no GitHub Pages: apaga as caches, anula o registo
// e recarrega as páginas abertas, que passam a ver o reencaminhamento para pjschool.tech.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    for (const nome of await caches.keys()) await caches.delete(nome);
    await self.registration.unregister();
    for (const cliente of await self.clients.matchAll({ type: 'window' })) cliente.navigate(cliente.url);
  })());
});

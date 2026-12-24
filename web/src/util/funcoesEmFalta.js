// As funções recentes que a aplicação (ou o Vue, o Vue Router e o Pinia) usa e faltam nos browsers mais antigos que
// suportamos (Chrome 64, iOS 12: ver vite.config.js). Uma linha por polyfill de src/polyfills.js (um teste confirma
// que as duas listas coincidem). Este ficheiro não importa nada: o build junta-o também ao sw.js (sw-plugin.js), para
// o service worker guardar os polyfills só nos aparelhos que precisam deles.
export const FUNCOES_RECENTES = [
  ['array/at', (g) => g.Array.prototype.at],
  ['string/at', (g) => g.String.prototype.at],
  ['array/find-last', (g) => g.Array.prototype.findLast],
  ['array/find-last-index', (g) => g.Array.prototype.findLastIndex],
  ['array/to-sorted', (g) => g.Array.prototype.toSorted],
  ['array/to-reversed', (g) => g.Array.prototype.toReversed],
  ['array/to-spliced', (g) => g.Array.prototype.toSpliced],
  ['array/with', (g) => g.Array.prototype.with],
  ['array/flat', (g) => g.Array.prototype.flat],
  ['array/flat-map', (g) => g.Array.prototype.flatMap],
  ['object/from-entries', (g) => g.Object.fromEntries],
  ['object/has-own', (g) => g.Object.hasOwn],
  ['object/group-by', (g) => g.Object.groupBy],
  ['global-this', (g) => g.globalThis],
  ['queue-microtask', (g) => g.queueMicrotask],
  ['promise/all-settled', (g) => g.Promise.allSettled],
  ['promise/finally', (g) => g.Promise.prototype.finally],
  ['string/replace-all', (g) => g.String.prototype.replaceAll],
  ['string/match-all', (g) => g.String.prototype.matchAll],
  ['string/trim-start', (g) => g.String.prototype.trimStart],
  ['string/trim-end', (g) => g.String.prototype.trimEnd],
];

/** As funções recentes que faltam a este browser (ou service worker), pelo nome do polyfill. */
export function funcoesEmFalta(g) {
  return FUNCOES_RECENTES.filter(([, existe]) => {
    try { return typeof existe(g) === 'undefined'; } catch (e) { return true; }
  }).map(([nome]) => nome);
}

/** Falta a este browser (ou service worker) alguma das funções recentes? Então precisa de src/polyfills.js. */
export const faltamFuncoes = (g) => funcoesEmFalta(g).length > 0;

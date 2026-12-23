// Compatibilidade com browsers antigos (Chrome 64 e iOS 12 em diante: ver vite.config.js).

/** Falta a este browser alguma das funções recentes que a aplicação usa? (Então carrega src/polyfills.js.) */
export function faltamFuncoes(g = globalThis) {
  const A = g.Array?.prototype ?? {};
  return !A.at || !A.findLast || !A.findLastIndex || !A.toSorted || !A.toReversed || !A.toSpliced || !A.with
    || !A.flat || !A.flatMap || !g.String?.prototype?.at || !g.String.prototype.replaceAll
    || !g.String.prototype.matchAll || !g.String.prototype.trimStart || !g.Object?.fromEntries || !g.Object.hasOwn
    || !g.Object.groupBy || !g.queueMicrotask || !g.Promise?.allSettled || !g.Promise.prototype.finally;
}

/** Carrega os polyfills só se fizerem falta (os browsers actuais não descarregam nada). */
export const prepararBrowser = (carregar = () => import('@/polyfills.js')) => (faltamFuncoes() ? carregar() : Promise.resolve());

/**
 * O arranque falhou porque o browser não percebe o código (sintaxe ou função em falta), e não por falta de rede?
 * Sem rede, o import() falha com «Failed to fetch dynamically imported module» (TypeError): isso não é um browser antigo.
 */
export function pareceBrowserAntigo(erro) {
  if (!erro) return false;
  if (erro.name === 'SyntaxError') return true;
  return erro.name === 'TypeError' && /is not a function|is not a constructor|undefined is not an object/i.test(erro.message ?? '');
}

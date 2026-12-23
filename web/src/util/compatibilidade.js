// Compatibilidade com browsers antigos (Chrome 64 e iOS 12 em diante: ver vite.config.js).
import { faltamFuncoes, funcoesEmFalta } from '@/util/funcoesEmFalta.js';

export { faltamFuncoes };

/** As funções que faltavam a este browser ao abrir, antes dos polyfills (para «Este aparelho»). */
export const polyfillsCarregados = [];

/** Carrega os polyfills só se fizerem falta (os browsers actuais não descarregam nada). */
export function prepararBrowser(carregar = () => import('@/polyfills.js')) {
  const faltam = funcoesEmFalta(globalThis);
  if (!faltam.length) return Promise.resolve();
  polyfillsCarregados.splice(0, polyfillsCarregados.length, ...faltam);
  return carregar();
}

/**
 * O arranque falhou porque o browser não percebe o código (sintaxe ou função em falta), e não por falta de rede?
 * Sem rede, o import() falha com «Failed to fetch dynamically imported module» (TypeError): isso não é um browser antigo.
 */
export function pareceBrowserAntigo(erro) {
  if (!erro) return false;
  if (erro.name === 'SyntaxError') return true;
  return erro.name === 'TypeError' && /is not a function|is not a constructor|undefined is not an object/i.test(erro.message ?? '');
}

// Compatibilidade com browsers antigos (Chrome 64 e iOS 12 em diante: ver vite.config.js).
import { faltamFuncoes } from '@/util/funcoesEmFalta.js';

export { faltamFuncoes };

/** Carrega os polyfills só se fizerem falta (os browsers actuais não descarregam nada). */
export const prepararBrowser = (carregar = () => import('@/polyfills.js')) => (faltamFuncoes(globalThis) ? carregar() : Promise.resolve());

/**
 * O arranque falhou porque o browser não percebe o código (sintaxe ou função em falta), e não por falta de rede?
 * Sem rede, o import() falha com «Failed to fetch dynamically imported module» (TypeError): isso não é um browser antigo.
 */
export function pareceBrowserAntigo(erro) {
  if (!erro) return false;
  if (erro.name === 'SyntaxError') return true;
  return erro.name === 'TypeError' && /is not a function|is not a constructor|undefined is not an object/i.test(erro.message ?? '');
}

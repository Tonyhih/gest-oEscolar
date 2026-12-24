import { PurgeCSS } from 'purgecss';
import { fileURLToPath, URL } from 'node:url';

// O CSS do Bootstrap tem ~230 KB (30 KB comprimido) e a aplicação usa menos de um terço. No build, ficam só as regras
// das classes que aparecem no código (src, index.html). O que se monta em tempo de execução a partir de partes
// (por exemplo `text-bg-${cor}`) tem de estar escrito por inteiro no código ou nos padrões de LISTA_SEGURA.
// Verificação: tests/cssUsado.test.js e as capturas do e2e/aparelhos.cjs.
const PASTA = fileURLToPath(new URL('.', import.meta.url));
export const CONTEUDO = ['src/**/*.vue', 'src/**/*.js', 'src/**/*.css', 'index.html'].map((g) => `${PASTA}${g}`);

// Variantes de cor, montadas por vezes a partir de dados (estado de um pedido, nível de uma percentagem)
export const LISTA_SEGURA = {
  standard: ['show', 'active', 'disabled', 'fade', 'collapsing', 'was-validated', 'is-invalid', 'is-valid'],
  greedy: [/^text-bg-/, /^btn-/, /^alert-/, /^bg-/, /^text-/, /^border-/, /^badge/, /^table-/, /^progress/],
};

export async function cssUsado(css) {
  const [r] = await new PurgeCSS().purge({
    content: CONTEUDO,
    css: [{ raw: css }],
    safelist: LISTA_SEGURA,
    keyframes: true,
    variables: false, // as variáveis --bs-* também são usadas pelo CSS próprio da aplicação
  });
  return r.css;
}

/** Plugin do Vite: aplica cssUsado ao CSS do Bootstrap, só no build. */
export function bootstrapSoOUsado() {
  return {
    name: 'pjschool-bootstrap-so-o-usado',
    apply: 'build',
    enforce: 'pre',
    async transform(codigo, id) {
      if (!/bootstrap\/dist\/css\/bootstrap(\.min)?\.css$/.test(id.split('?')[0])) return null;
      return { code: await cssUsado(codigo), map: null };
    },
  };
}

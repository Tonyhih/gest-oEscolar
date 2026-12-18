import { createHash } from 'node:crypto';

/**
 * Política de segurança de conteúdo (CSP) no index.html da versão publicada.
 * O GitHub Pages não deixa enviar cabeçalhos, por isso vai numa <meta> (na VPS o Caddy junta outros cabeçalhos). Só corre scripts da própria
 * aplicação (e o pequeno script do tema, pelo seu hash) e só fala com a API: se alguém conseguisse
 * injectar código numa página, não o carregava de fora nem enviava a sessão para outro servidor.
 * No `vite dev` não se aplica (o recarregamento a quente precisa de scripts em linha).
 */
export function politicaSeguranca(urlApi) {
  // Na VPS a API está no mesmo endereço (/api/v1): basta 'self'
  const api = urlApi.startsWith('/') ? '' : new URL(urlApi).origin;
  return {
    name: 'pjschool-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
          .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
        const politica = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`.trim(),
          // Os componentes (Bootstrap, Vue) põem estilos em linha
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          `connect-src 'self' ${api}`.trim(),
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');
        return html.replace('<meta charset="utf-8" />',
          `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${politica}" />`);
      },
    },
  };
}

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A app Android (Trusted Web Activity) só abre sem a barra do navegador se o site
// publicar em /.well-known/assetlinks.json a impressão SHA-256 da chave que assina o APK.
const raiz = join(__dirname, '..');

describe('Digital Asset Links da app Android', () => {
  const links = JSON.parse(readFileSync(join(raiz, 'public/.well-known/assetlinks.json'), 'utf8'));

  it('liga o site ao pacote tech.pjschool.twa com uma impressão SHA-256', () => {
    expect(links).toHaveLength(1);
    const [ligacao] = links;
    expect(ligacao.relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(ligacao.target.namespace).toBe('android_app');
    expect(ligacao.target.package_name).toBe('tech.pjschool.twa');
    expect(ligacao.target.sha256_cert_fingerprints).toHaveLength(1);
    expect(ligacao.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it('o Caddy não guarda o ficheiro em cache', () => {
    const caddy = readFileSync(join(raiz, 'Caddyfile'), 'utf8');
    expect(caddy).toMatch(/@semCache path [^\n]*\/\.well-known\/assetlinks\.json/);
  });
});

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { imagemQr } from '@/util/qr.js';

// Revisão de segurança, etapa 07: nenhum HTML vindo de dados entra na página
const ficheiros = (pasta) => readdirSync(pasta).flatMap((n) => {
  const p = join(pasta, n);
  return statSync(p).isDirectory() ? ficheiros(p) : [p];
}).filter((p) => /\.(vue|js)$/.test(p));

describe('Sem HTML injectado', () => {
  it('nenhum componente usa v-html, innerHTML, outerHTML, insertAdjacentHTML nem document.write', () => {
    const perigosos = /v-html|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write|\beval\(/;
    const encontrados = ficheiros(join(__dirname, '../src')).filter((p) => perigosos.test(readFileSync(p, 'utf8')));
    expect(encontrados).toEqual([]);
  });

  it('o código QR é uma imagem SVG em data: (para um <img>), com o endereço só lá dentro', async () => {
    const ligacao = 'https://exemplo.test/#/activar?codigo=ABC123';
    const src = await imagemQr(ligacao);
    expect(src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    const svg = decodeURIComponent(src.split(',')[1]);
    expect(svg).toMatch(/^<svg[\s>]/);
    expect(svg).not.toMatch(/<script|on\w+=/i);
  });
});

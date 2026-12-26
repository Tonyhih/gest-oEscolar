// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import configuracao from '../vite.config.js';

// Cada página pública de funcionalidade (funcionalidades/<nome>/index.html) entra no build como página própria
describe('Build das páginas públicas', () => {
  it('o index.html, «Quem somos» e todas as páginas de funcionalidade são entradas do build', () => {
    const nomes = readdirSync(join(__dirname, '..', 'funcionalidades'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    const entradas = Object.values(configuracao.build.rollupOptions.input).map((c) => c.replace(/\\/g, '/'));
    expect(entradas.some((c) => c.endsWith('/web/index.html'))).toBe(true);
    expect(nomes.length).toBeGreaterThan(0);
    for (const nome of nomes) expect(entradas.some((c) => c.endsWith(`/funcionalidades/${nome}/index.html`))).toBe(true);
    expect(entradas.some((c) => c.endsWith('/web/quem-somos/index.html'))).toBe(true);
    expect(entradas).toHaveLength(nomes.length + 2);
  });
});

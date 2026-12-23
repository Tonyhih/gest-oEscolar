// @vitest-environment node
// Aplicação mais leve: do CSS do Bootstrap só ficam as regras das classes usadas (css-usado.js).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cssUsado } from '../css-usado.js';

const BOOTSTRAP = readFileSync(new URL('../node_modules/bootstrap/dist/css/bootstrap.min.css', import.meta.url), 'utf8');
const ficheiros = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? ficheiros(join(d, f)) : /\.(vue|js)$/.test(f) ? [join(d, f)] : []));
const SRC = new URL('../src', import.meta.url).pathname;

describe('CSS do Bootstrap só com o que se usa', () => {
  it('fica com menos de metade e mantém as classes usadas e as variantes de cor', async () => {
    const css = await cssUsado(BOOTSTRAP);
    expect(css.length).toBeLessThan(BOOTSTRAP.length / 2);
    for (const c of ['.btn-primary', '.card-header', '.d-flex', '.gap-2', '.text-bg-success', '.alert-warning', '.visually-hidden', '.form-control']) {
      expect(css, c).toContain(c);
    }
    // Uma classe que o PJschool não usa
    expect(css).not.toContain('.carousel-item');
  }, 30000);

  it('nenhuma classe do Bootstrap se monta a partir de partes que a lista segura não cobre', () => {
    // Ex.: :class="`btn-${tipo}`" — a lista segura cobre text-bg-, btn-, alert-, bg-, text-, border-, badge, table-, progress
    const perigosos = /['"`](col|row|g|m[sxytbe]?|p[sxytbe]?|d|justify-content|align-items|fs|fw|w|h|rounded|shadow|list-group-item|nav|navbar|spinner)-\$\{|['"`](col|row|m[sxytbe]?|p[sxytbe]?|d|fs|fw|w|h|list-group-item|spinner)-['"`] *\+/;
    const classes = (texto) => [...texto.matchAll(/:?class="([^"]*)"|classList\.(?:add|toggle)\(([^)]*)\)|className\s*=\s*([^;\n]*)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const achados = ficheiros(SRC).flatMap((f) => classes(readFileSync(f, 'utf8')).filter((c) => perigosos.test(c)).map((c) => `${f}: ${c}`));
    expect(achados).toEqual([]);
  });
});

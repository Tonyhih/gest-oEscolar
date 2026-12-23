// @vitest-environment node
// O service worker e os polyfills nos aparelhos antigos (Chrome 64, iOS 12): o build gera um sw.js que eles percebem,
// que guarda os polyfills só onde fazem falta, e o código da aplicação não usa funções recentes sem polyfill.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'acorn';
import { FUNCOES_RECENTES, faltamFuncoes } from '@/util/funcoesEmFalta.js';
import { servicoSemInternet } from '../sw-plugin.js';

const raiz = join(__dirname, '..');

describe('service worker nos aparelhos antigos', () => {
  async function gerarSw() {
    const plugin = servicoSemInternet({ alvos: ['chrome64', 'safari12', 'firefox67', 'edge79'] });
    plugin.configResolved({ root: raiz });
    let sw;
    const bundle = {
      'index.html': { fileName: 'index.html', type: 'asset', source: '<html></html>' },
      'assets/arranque-a1.js': { fileName: 'assets/arranque-a1.js', type: 'chunk', code: 'x' },
      'assets/polyfills-b2.js': { fileName: 'assets/polyfills-b2.js', type: 'chunk', code: 'y' },
    };
    await plugin.generateBundle.call({ emitFile: (f) => { sw = f.source; } }, {}, bundle);
    return sw;
  }

  it('o sw.js gerado não usa sintaxe que o iOS 12 e 13 não percebem («??», «?.»), senão nem se instalava', async () => {
    const sw = await gerarSw();
    expect(() => parse(sw, { ecmaVersion: 2019 })).not.toThrow();
  });

  it('os polyfills só entram na lista dos aparelhos que precisam deles', async () => {
    const sw = await gerarSw();
    expect(sw).toMatch(/FICHEIROS = \[[^\]]*"assets\/arranque-a1\.js"/);
    expect(sw).not.toMatch(/FICHEIROS = \[[^\]]*polyfills/);
    expect(sw).toMatch(/FICHEIROS_ANTIGOS = \["assets\/polyfills-b2\.js"\]/);
    // O motor do service worker diz se faltam funções, com o mesmo código da página
    const correr = new Function('self', `${sw.slice(sw.indexOf('const FUNCOES_RECENTES'), sw.indexOf('const PARA_GUARDAR'))}; return faltamFuncoes(self);`);
    expect(correr(globalThis)).toBe(false);
    expect(correr({ ...globalThis, Array, Object: { ...Object, hasOwn: undefined }, String, Promise })).toBe(true);
  });

  it('a lista das funções recentes e os polyfills coincidem (uma linha de cada lado)', () => {
    const importados = [...readFileSync(join(raiz, 'src/polyfills.js'), 'utf8').matchAll(/core-js\/actual\/([a-z/-]+)'/g)].map((m) => m[1]);
    expect(importados.sort()).toEqual(FUNCOES_RECENTES.map(([n]) => n).sort());
    expect(faltamFuncoes(globalThis)).toBe(false);
  });

  it('o código da aplicação não usa funções recentes sem polyfill (ou sem verificar se existem)', () => {
    // Funções que faltam no Chrome 64 / iOS 12 e não estão em src/polyfills.js: só com «?.» (verificar se existe)
    const PROIBIDAS = [
      /structuredClone\(/, /crypto\.randomUUID\(/, /\.replaceChildren\(/, /new ResizeObserver\(/, /Promise\.any\(/,
      /Intl\.(ListFormat|RelativeTimeFormat|Segmenter|DisplayNames)\b/, /requestIdleCallback\(/, /AbortSignal\.(timeout|any)\(/,
      /Promise\.withResolvers\(/, /Array\.fromAsync\(/, /Map\.groupBy\(/, /new WeakRef\(/, /\.isWellFormed\(/,
      /\?\?=|\|\|=|&&=/,
    ];
    const ficheiros = (pasta) => readdirSync(pasta).flatMap((n) => {
      const c = join(pasta, n);
      return statSync(c).isDirectory() ? ficheiros(c) : (/\.(js|vue)$/.test(n) ? [c] : []);
    });
    const achados = [];
    for (const f of ficheiros(join(raiz, 'src'))) {
      const linhas = readFileSync(f, 'utf8').split('\n');
      linhas.forEach((l, i) => {
        const codigo = l.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
        for (const re of PROIBIDAS) if (re.test(codigo)) achados.push(`${f.slice(raiz.length + 1)}:${i + 1}: ${l.trim()}`);
      });
    }
    expect(achados).toEqual([]);
  });
});


import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { existsSync, readdirSync } from 'node:fs';
import { politicaSeguranca } from './csp.js';
import { servicoSemInternet } from './sw-plugin.js';
import { bootstrapSoOUsado } from './css-usado.js';
import { gapFlexPostcss } from './gap-flex.js';

// Browsers onde a aplicação corre (docs/07-funcionalidades.md, «Aparelhos»): telemóveis Android com o Chrome 64 ou
// mais recente (Android 5 em diante), iPhone e iPad com iOS 12 ou mais recente, e computadores com o Chrome, o Edge,
// o Firefox ou o Safari dos últimos anos. O código é convertido para a sintaxe destes browsers; as funções que lhes
// faltam (ex.: Array.prototype.at, Object.hasOwn) vêm de src/polyfills.js, descarregado só por esses browsers.
// Mais antigos (sem módulos JavaScript) mostram um aviso para actualizar o browser (index.html).
const ALVOS = ['chrome64', 'safari12', 'firefox67', 'edge79'];

// Páginas públicas de cada funcionalidade (HTML simples para o Google): funcionalidades/<nome>/index.html.
// Entram no build como páginas próprias, com a mesma política de segurança (CSP) do index.html.
const pastaFuncionalidades = fileURLToPath(new URL('./funcionalidades', import.meta.url));
const paginasFuncionalidades = Object.fromEntries(
  readdirSync(pastaFuncionalidades, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`${pastaFuncionalidades}/${d.name}/index.html`))
    .map((d) => [`funcionalidade-${d.name}`, `${pastaFuncionalidades}/${d.name}/index.html`]),
);

// Página pública «Quem somos» (https://pjschool.tech/quem-somos/)
const paginaQuemSomos = fileURLToPath(new URL('./quem-somos/index.html', import.meta.url));

export default defineConfig({
  plugins: [
    vue(),
    bootstrapSoOUsado(),
    politicaSeguranca(process.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'),
    servicoSemInternet({ alvos: ALVOS }),
  ],
  // A aplicação fica na raiz do domínio; VITE_BASE só é preciso para a servir numa subpasta
  base: process.env.VITE_BASE ?? '/',
  // Chrome 64–83 e iOS 12 a 14.0: margens no lugar do «gap» em flex (gap-flex.js)
  css: { postcss: { plugins: [gapFlexPostcss()] } },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: ALVOS,
    cssTarget: ALVOS,
    chunkSizeWarningLimit: 300,
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), 'quem-somos': paginaQuemSomos, ...paginasFuncionalidades } },
  },
  test: { environment: 'jsdom' },
});

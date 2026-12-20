import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { existsSync, readdirSync } from 'node:fs';
import { politicaSeguranca } from './csp.js';
import { servicoSemInternet } from './sw-plugin.js';

// Páginas públicas de cada funcionalidade (HTML simples para o Google): funcionalidades/<nome>/index.html.
// Entram no build como páginas próprias, com a mesma política de segurança (CSP) do index.html.
const pastaFuncionalidades = fileURLToPath(new URL('./funcionalidades', import.meta.url));
const paginasFuncionalidades = Object.fromEntries(
  readdirSync(pastaFuncionalidades, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`${pastaFuncionalidades}/${d.name}/index.html`))
    .map((d) => [`funcionalidade-${d.name}`, `${pastaFuncionalidades}/${d.name}/index.html`]),
);

export default defineConfig({
  plugins: [vue(), politicaSeguranca(process.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'), servicoSemInternet()],
  // A aplicação fica na raiz do domínio; VITE_BASE só é preciso para a servir numa subpasta
  base: process.env.VITE_BASE ?? '/',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    chunkSizeWarningLimit: 300,
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), ...paginasFuncionalidades } },
  },
  test: { environment: 'jsdom' },
});

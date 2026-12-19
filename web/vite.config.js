import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { politicaSeguranca } from './csp.js';
import { servicoSemInternet } from './sw-plugin.js';

export default defineConfig({
  plugins: [vue(), politicaSeguranca(process.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'), servicoSemInternet()],
  // A aplicação fica na raiz do domínio; VITE_BASE só é preciso para a servir numa subpasta
  base: process.env.VITE_BASE ?? '/',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { chunkSizeWarningLimit: 300 },
  test: { environment: 'jsdom' },
});

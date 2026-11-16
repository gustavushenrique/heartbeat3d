/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Onde a API real atende. Fora do Compose é a porta publicada na máquina; dentro dele o
// compose.yaml aponta para o serviço (http://api:8080).
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    // Só as rotas da API real passam pelo proxy. As do mock (/api/... sem o v1) nunca chegam
    // aqui: o MSW responde no navegador (docs/front/integracao-com-a-api.md).
    proxy: {
      // xfwd acrescenta o X-Forwarded-For, para o limite por IP da API contar o visitante e
      // não o proxy.
      '/api/v1': { target: apiTarget, changeOrigin: true, xfwd: true },
      '/health': { target: apiTarget, changeOrigin: true, xfwd: true },
    },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  css: {
    modules: { localsConvention: 'camelCaseOnly' },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});

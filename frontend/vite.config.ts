/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

// Calagopus backend (same origin in production via Caddy; proxied in dev). See docs/decisions/0001.
const CALAGOPUS = process.env.CALAGOPUS_URL ?? 'http://127.0.0.1:8000';
const proxied = ['/api', '/openapi.json', '/avatars', '/assets', '/wings-proxy'];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // never inline assets as data: URLs: the CSP (font-src/img-src 'self') blocks them
  build: { assetsDir: '_h0', sourcemap: true, target: 'es2022', assetsInlineLimit: 0 },
  server: {
    port: 5173,
    proxy: Object.fromEntries(proxied.map((p) => [p, { target: CALAGOPUS, ws: true }])),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});

/// <reference types="vitest/config" />

import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error plain ESM build script, no types
import { buildDsSite } from './ds-site/build.mjs';

// Calagopus backend: same origin in production via Caddy (ADR 0001); proxied in dev.
const CALAGOPUS = process.env.CALAGOPUS_URL ?? 'http://127.0.0.1:8000';
const proxied = ['/api', '/openapi.json', '/avatars', '/assets', '/wings-proxy'];

// The Cap captcha loads pako's inflate build by URL, but pako's package "exports" hide that file: point at it
// directly, as the stock Calagopus vite.config.ts does.
const pakoInflate = join(
  dirname(fileURLToPath(import.meta.resolve('pako/package.json'))),
  'dist/browser/pako_inflate.umd.min.js',
);

/** The design system site at /design (D-047): design-system/ plus the viewer, written into dist after the build. */
const dsSite = (): Plugin => ({
  name: 'h0-ds-site',
  apply: 'build',
  async closeBundle() {
    const n = await buildDsSite(fileURLToPath(new URL('./dist/', import.meta.url)));
    console.log(`design system site: ${n} components in dist/design/`);
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), dsSite()],
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      { find: /^pako\/dist\/browser\/pako_inflate\.umd\.min\.js/, replacement: pakoInflate },
    ],
  },
  // Never inline assets as data: URLs (CSP font-src/img-src 'self'). Hashed assets live under /_h0/ (Caddy caches it).
  build: { assetsDir: '_h0', sourcemap: true, target: 'es2022', assetsInlineLimit: 0 },
  server: { port: 5173, proxy: Object.fromEntries(proxied.map((p) => [p, { target: CALAGOPUS, ws: true }])) },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    testTimeout: 15_000,
  },
});

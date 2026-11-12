// Renders the app icons (PNG) from the favicon design. Usage: node icons.mjs <public dir>
import { chromium } from 'playwright';
const out = process.argv[2];
// full-bleed square (iOS/Android round the corners themselves); same artwork as favicon.svg
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${s}" height="${s}"><rect width="32" height="32" fill="#000"/><path d="M6 20h20M9 15a7 7 0 0 1 14 0" fill="none" stroke="#2563eb" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const b = await chromium.launch();
const p = await b.newPage();
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<html><body style="margin:0;background:#000">${svg(size)}</body></html>`);
  await p.screenshot({ path: `${out}/${name}`, clip: { x: 0, y: 0, width: size, height: size } });
}
await b.close();
console.log('ok');

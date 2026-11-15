// Smoke test of the LIVE site while signed out (no mocks, never anyone's account): / sends to /login, the sign-in
// page renders, no CSP or script errors, axe clean. Usage: ./run.sh live.mjs out/
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { axe, ORIGIN } from './lib.mjs';

const out = process.argv[2] ?? 'out';
await mkdir(out, { recursive: true });
const b = await chromium.launch();
let bad = 0;
for (const [w, h, tag] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    // a 401 from /api/client/account is how a signed-out visit looks
    // Turnstile's own frame logs (its CSP, obfuscated %c lines) are Cloudflare's, not the app's
    const fromTurnstile = /challenges\.cloudflare\.com/.test(m.location()?.url ?? '') || /^%c|challenges\.cloudflare\.com/.test(t);
    if (m.type() === 'error' && !fromTurnstile && !/401|Failed to load resource/.test(t)) errors.push(t.slice(0, 200));
  });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor({ timeout: 15000 });
  if (!page.url().startsWith(`${ORIGIN}/login`)) errors.push(`not redirected to /login: ${page.url()}`);
  await page.screenshot({ path: `${out}/live-login-${tag}.png` });
  // axe is injected as a script, which the live CSP rightly refuses: run it in a second context that bypasses
  // the CSP for the tool only (the error check above ran under the real policy).
  const ctx2 = await b.newContext({ viewport: { width: w, height: h }, bypassCSP: true });
  const p2 = await ctx2.newPage();
  await p2.goto(`${ORIGIN}/login`, { waitUntil: 'networkidle' });
  await p2.getByRole('heading', { name: 'Welcome back' }).waitFor({ timeout: 15000 });
  const v = await axe(p2);
  await ctx2.close();
  if (v.length || errors.length) bad++;
  console.log('live', tag, page.url().replace(ORIGIN, ''), v.length ? `axe: ${v.join(' ; ')}` : 'axe ok', errors.length ? `| ${errors.join(' || ')}` : '');
  await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);

// Turnstile on the sign-in page in a real browser, with Cloudflare's always-pass TEST site key
// (1x00000000000000000000AA, developers.cloudflare.com/turnstile/troubleshooting/testing). The panel API is faked:
// /api/settings says captcha=turnstile, /api/auth/login records its body. Two runs:
//   live CSP → since 2026-11-11 (challenges.cloudflare.com in script-src/frame-src) the widget must render with no
//              CSP errors; before that change this run checked the fallback to the classic panel;
//   CSP bypassed in this browser only → the real widget renders and its token reaches the login body.
// Usage: node captcha.mjs [outdir]
import { chromium } from 'playwright';
const out = process.argv[2];
const settings = { app: { name: 'H0rizon', password_login_enabled: true, registration_enabled: true }, captcha_provider: { type: 'turnstile', site_key: '1x00000000000000000000AA' }, webauthn: { enabled: true, allow_discoverable: true } };
const b = await chromium.launch();
for (const bypassCSP of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 900 }, bypassCSP });
  const p = await ctx.newPage();
  const bodies = [];
  const cspErrors = [];
  p.on('console', (m) => /Content Security Policy/.test(m.text()) && cspErrors.push(m.text().slice(0, 140)));
  await p.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/settings') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(settings) });
    if (u.pathname === '/api/auth/login') {
      bodies.push(JSON.parse(r.request().postData() ?? '{}'));
      return r.fulfill({ status: 400, contentType: 'application/json', body: '{"errors":["invalid username or password"]}' });
    }
    return r.fulfill({ status: 401, contentType: 'application/json', body: '{"errors":["unauthorized"]}' });
  });
  await p.goto('https://panel.ofekassiag.com/login', { waitUntil: 'networkidle' });
  console.log(`\n== ${bypassCSP ? 'CSP bypassed (as after the Caddy change)' : 'live CSP (today)'}`);
  if (!bypassCSP) {
    await p.locator('.captcha input[name="cf-turnstile-response"]').waitFor({ state: 'attached', timeout: 20000 }).then(
      () => console.log('PASS widget renders under the live CSP'),
      () => console.log('FAIL no widget under the live CSP'),
    );
    console.log(cspErrors.length ? `FAIL CSP errors: ${cspErrors.join(' | ')}` : 'PASS no CSP errors');
    const fallback = await p.getByText(/human check couldn't load/).count();
    console.log(fallback ? 'FAIL fallback shown' : 'PASS no fallback to old.');
  } else {
    // the widget's iframe sits in a closed shadow root; its hidden response field is visible to us
    const resp = p.locator('.captcha input[name="cf-turnstile-response"]');
    await resp.waitFor({ state: 'attached', timeout: 20000 }).then(() => console.log('PASS Cloudflare widget rendered'), () => console.log('FAIL no widget'));
    // the test key passes on its own; give it a moment to hand out the token
    await p.waitForTimeout(4000);
    await p.getByLabel('Username or email').fill('someone');
    await p.getByLabel('Password').fill('wrong');
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await p.getByRole('alert').waitFor();
    const alert = await p.getByRole('alert').innerText();
    console.log(bodies[0]?.captcha ? `PASS login body carries captcha token (${String(bodies[0].captcha).slice(0, 24)}…)` : `FAIL no token; alert: ${alert}`);
    console.log(`server error shown: "${alert}"`);
    await p.waitForTimeout(3000);
    console.log((await resp.count()) === 1 ? 'PASS a fresh widget replaced the spent one' : `FAIL widget count ${await resp.count()}`);
    if (out) await p.screenshot({ path: `${out}/captcha-login.png` });
    // sign-up form also renders it
    await p.goto('https://panel.ofekassiag.com/login?mode=register', { waitUntil: 'networkidle' });
    await p.locator('.captcha input[name="cf-turnstile-response"]').waitFor({ state: 'attached', timeout: 20000 }).then(() => console.log('PASS widget on the sign-up form'), () => console.log('FAIL no widget on sign-up'));
    if (out) await p.screenshot({ path: `${out}/captcha-register.png`, fullPage: true });
  }
  await ctx.close();
}
await b.close();

// Sign-in flows in a real browser against a fake API: password + authenticator code, recovery code,
// sign-up. Usage: node login.mjs
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const settings = { captcha_provider: { type: 'none' }, app: { name: 'H0rizon', password_login_enabled: true, registration_enabled: true, two_factor_accepted_methods: ['totp'] }, webauthn: { enabled: true, allow_discoverable: true }, server: {}, user: {} };
const b = await chromium.launch();
async function flow(name, steps) {
  const sent = [];
  let signedIn = false;
  const p = await (await b.newContext()).newPage();
  p.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
  await p.route('**/api/**', async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
    const body = req.method() === 'GET' ? null : JSON.parse(req.postData() || 'null');
    if (u.pathname === '/api/settings') return json(200, settings);
    if (u.pathname === '/api/client/account' && !signedIn) return json(401, { errors: ['unauthorized'] });
    if (u.pathname === '/api/auth/login') { sent.push(['login', body]); return json(200, { type: 'two_factor_required', token: 'tok', methods: ['totp'], user: { username: 'ofek' } }); }
    if (u.pathname === '/api/auth/login/checkpoint') { sent.push(['checkpoint', body]); signedIn = true; return json(200, { user: { username: 'ofek' } }); }
    if (u.pathname === '/api/auth/register') { sent.push(['register', body]); signedIn = true; return json(200, { user: { username: body.username } }); }
    const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
    if (!hit) return json(404, { errors: ['x'] });
    return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : json(200, hit[1]);
  });
  await p.goto('https://panel.ofekassiag.com/servers/srv/files', { waitUntil: 'networkidle' });
  const redirected = p.url();
  await steps(p);
  await p.waitForTimeout(800);
  console.log(name, '| redirected to login:', redirected.includes('/login?next='), '| sent:', JSON.stringify(sent), '| ends at:', new URL(p.url()).pathname);
  await p.context().close();
}
await flow('totp', async (p) => {
  await p.getByLabel('Username or email').fill('ofek');
  await p.getByLabel('Password').fill('pw');
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.getByRole('textbox').first().fill('123456');
  await p.keyboard.press('Enter');
});
await flow('recovery', async (p) => {
  await p.getByLabel('Username or email').fill('ofek');
  await p.getByLabel('Password').fill('pw');
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.getByRole('button', { name: 'Use a recovery code' }).click();
  await p.getByRole('textbox').first().fill('abcde12345');
  await p.keyboard.press('Enter');
});
await flow('register', async (p) => {
  await p.getByRole('link', { name: 'Create an account' }).click();
  await p.getByLabel('Username').fill('steve_1');
  await p.getByLabel('Email').fill('steve@example.com');
  await p.getByLabel('Password', { exact: true }).fill('longenough');
  await p.getByLabel('Confirm password').fill('longenough');
  await p.getByRole('button', { name: 'Create account' }).click();
});
await b.close();

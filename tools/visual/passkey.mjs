// Passkeys with Chrome's virtual authenticator (CDP WebAuthn) against a fake Calagopus API: register in
// Account → Passkeys, then "Sign in with a passkey" on the login page. Usage: node passkey.mjs
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const regChallenge = b64u(randomBytes(32));
const loginChallenge = b64u(randomBytes(32));
let regBody = null;
let loginBody = null;
const settings = { captcha_provider: { type: 'none' }, app: { name: 'H0rizon', password_login_enabled: true, registration_enabled: true, two_factor_accepted_methods: ['totp'] }, webauthn: { enabled: true, allow_discoverable: true }, server: { max_subuser_count: 25 }, user: { allow_changing_avatar: true } };
const b = await chromium.launch();
const ctx = await b.newContext();
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
const cdp = await ctx.newCDPSession(p);
await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
await p.route('**/api/**', async (r) => {
  const req = r.request();
  const u = new URL(req.url());
  const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  if (u.pathname === '/api/settings') return json(200, settings);
  if (u.pathname === '/api/client/account/security-keys' && req.method() === 'POST')
    return json(200, {
      security_key: { uuid: 'k1', name: 'Laptop', created: new Date().toISOString() },
      options: { publicKey: { rp: { id: 'ofekassiag.com', name: 'H0rizon' }, user: { id: b64u('user-1'), name: 'ofek', displayName: 'ofek' }, challenge: regChallenge, pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 60000, attestation: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' } } },
    });
  if (u.pathname === '/api/client/account/security-keys/k1/challenge') { regBody = JSON.parse(req.postData()); return json(200, {}); }
  if (u.pathname === '/api/client/account/security-keys') return json(200, { security_keys: { total: 0, per_page: 100, page: 1, data: [] } });
  if (u.pathname === '/api/auth/login/security-key/discoverable' && req.method() === 'GET')
    return json(200, { uuid: 'c1', options: { publicKey: { challenge: loginChallenge, rpId: 'ofekassiag.com', allowCredentials: [], userVerification: 'preferred', timeout: 60000 } } });
  if (u.pathname === '/api/auth/login/security-key/discoverable') { loginBody = JSON.parse(req.postData()); return json(200, { user: { username: 'ofek' } }); }
  const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
  if (!hit) return json(404, { errors: ['x'] });
  return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : json(200, hit[1]);
});
await p.goto('https://panel.ofekassiag.com/me?tab=passkeys', { waitUntil: 'networkidle' });
await p.getByRole('button', { name: 'Add passkey' }).click();
await p.getByRole('dialog').getByRole('textbox').fill('Laptop');
await p.getByRole('dialog').getByRole('button', { name: /Continue|Next|Add/ }).click();
await p.getByRole('dialog').locator('input[type=password], input').first().fill('hunter2');
await p.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
for (let i = 0; i < 20 && !regBody; i++) await p.waitForTimeout(250);
const cred = regBody?.public_key_credential;
const cd = cred ? JSON.parse(Buffer.from(cred.response.clientDataJSON, 'base64url').toString()) : null;
console.log('register: sent', !!cred, '| type', cd?.type, '| challenge ok', cd?.challenge === regChallenge, '| origin', cd?.origin, '| has attestationObject', !!cred?.response?.attestationObject, '| id==rawId', cred?.id === cred?.rawId);
// sign in with it (discoverable, no username)
await p.goto('https://panel.ofekassiag.com/login', { waitUntil: 'networkidle' });
await p.getByRole('button', { name: 'Sign in with a passkey' }).click();
for (let i = 0; i < 20 && !loginBody; i++) await p.waitForTimeout(250);
const a = loginBody?.public_key_credential;
const cd2 = a ? JSON.parse(Buffer.from(a.response.clientDataJSON, 'base64url').toString()) : null;
console.log('login: sent', !!a, '| uuid', loginBody?.uuid, '| type', cd2?.type, '| challenge ok', cd2?.challenge === loginChallenge, '| has signature', !!a?.response?.signature, '| userHandle', a?.response?.userHandle && Buffer.from(a.response.userHandle, 'base64url').toString());
await b.close();

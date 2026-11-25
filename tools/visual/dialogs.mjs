// Computed styles of the two shadcn dialogs that wear the dialog shell (Saved views, Create wizard), dark and light,
// next to a RichDialog-free baseline: real-browser getComputedStyle, not class names. Mocked /api only.
// Usage: ./run.sh dialogs.mjs
import { chromium } from 'playwright';
import { open, ORIGIN, serve } from './lib.mjs';

const settings = { app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true }, captcha_provider: { type: 'none' }, webauthn: { enabled: true, allow_discoverable: true } };
const user = { uuid: 'u-steve', username: 'steve', email: 'steve@example.com', name_first: 'Steve', admin: true, role: null, require_two_factor: false, two_factor_satisfied: true, require_email_verification: false, email_verified: true };
const nodes = [{ uuid: 'n1', name: 'node1', location: { uuid: 'l1', name: 'Frankfurt' }, deployment_enabled: true, maintenance_enabled: false, url: 'https://node1.example.com', sftp_port: 2022, memory: 65536, disk: 1048576, created: '2026-01-01T00:00:00Z' }];
const page1 = (k, data) => ({ [k]: { total: data.length, per_page: 100, page: 1, data } });
const view = (id, name, shared, mine) => ({ id, name, query: { search: '', bucket: null, states: [], nodes: [], eggs: [], group: 'none', sort: 'name' }, shared, mine, owner_username: mine ? 'steve' : 'mia' });
const routes = [
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { user }],
  [/^\/api\/admin\/servers$/, page1('servers', [])],
  [/^\/api\/admin\/nodes$/, page1('nodes', nodes)],
  [/^\/api\/admin\/nodes\/[^/]+\/system\/stats$/, { stats: { cpu: { used: 1, threads: 8, model: 'x' }, memory: { used: 1, used_process: 0, total: 68719476736 }, disk: { used: 1, total: 1099511627776 }, network: {} } }],
  [/^\/api\/admin\/nodes\/[^/]+\/servers\/resources$/, { resources: {} }],
  [/^\/api\/admin\/h0rizon\/servers\/status$/, { servers: [] }],
  [/^\/api\/admin\/h0rizon\/settings\/wizard$/, { software_style: 'sentence' }],
  [/^\/api\/admin\/h0rizon\/views$/, { views: [view('v1', 'node2 Paper', false, true), view('v2', 'Big ones', true, false)] }],
];
const measure = (sel) => (p) => p.evaluate((s) => {
  const el = document.querySelector(s.box);
  const c = getComputedStyle(el), t = getComputedStyle(el.querySelector(s.title));
  const bad = el.querySelectorAll('[class*="destructive"]').length;
  return { radius: c.borderRadius, bg: c.backgroundColor, border: `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`, shadow: c.boxShadow, lift: c.backgroundImage, padding: c.padding,
    titleSize: t.fontSize, titleWeight: t.fontWeight, titleLine: t.lineHeight, titleFont: t.fontFamily.split(',')[0], destructive: c.getPropertyValue('--destructive').trim(), bad: c.getPropertyValue('--bad').trim() };
}, sel);
const browser = await chromium.launch();
for (const theme of ['dark', 'light']) {
  for (const [name, act, sel] of [
    ['views', (p) => p.getByTestId('fleet-views').getByRole('button', { name: 'Save or manage' }).click(), { box: '[role=dialog][data-slot=dialog-content]', title: '[data-slot=dialog-title]' }],
    ['wizard', (p) => p.getByRole('button', { name: 'Create server' }).first().click(), { box: '[role=dialog][data-slot=dialog-content]', title: '[data-slot=dialog-title]' }],
  ]) {
    const o = await open(browser, { theme, width: 1440, height: 900 });
    await serve(o.page, routes);
    await o.page.route('https://mcjars.app/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"types":{}}' }));
    await o.page.goto(`${ORIGIN}/manage/servers`);
    await o.page.locator('[data-testid=fleet-sentence], [role=alert], [data-testid=fleet-views]').first().waitFor({ timeout: 20000 });
    await o.page.waitForTimeout(500);
    await act(o.page);
    await o.page.locator(sel.box).waitFor();
    await o.page.waitForTimeout(600);
    console.log(theme, name, JSON.stringify(await measure(sel)(o.page)), 'errors', JSON.stringify(o.errors));
    await o.ctx.close();
  }
}
await browser.close();

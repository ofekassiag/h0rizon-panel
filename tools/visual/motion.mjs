// Dialog motion (owner, 2026-11-25): every dialog enters and leaves the same way. Opens and closes a RichDialog and a
// ConfirmDialog (the /ds gallery), the Saved views dialog and the Create wizard (admin › All servers, mocked /api) at
// desktop and phone width, with and without reduced motion. Each frame (requestAnimationFrame) records whether the
// dialog and its scrim are in the DOM and their computed animation-name / animation-duration / opacity, timed from the
// in-page open click or Escape keydown. Exit code 1 when a dialog is gone before ~80ms or still there at ~300ms after
// close, or the enter/exit animation names are wrong. Usage: ./run.sh motion.mjs
import { chromium } from 'playwright';
import { open, ORIGIN, serve } from './lib.mjs';

const settings = { app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true }, captcha_provider: { type: 'none' }, webauthn: { enabled: true, allow_discoverable: true } };
const user = { uuid: 'u-steve', username: 'steve', email: 'steve@example.com', name_first: 'Steve', admin: true, role: null, require_two_factor: false, two_factor_satisfied: true, require_email_verification: false, email_verified: true };
const nodes = [{ uuid: 'n1', name: 'node1', location: { uuid: 'l1', name: 'Frankfurt' }, deployment_enabled: true, maintenance_enabled: false, url: 'https://node1.example.com', sftp_port: 2022, memory: 65536, disk: 1048576, created: '2026-01-01T00:00:00Z' }];
const page1 = (k, data) => ({ [k]: { total: data.length, per_page: 100, page: 1, data } });
const view = (id, name, shared, mine) => ({ id, name, query: { search: '', bucket: null, states: [], nodes: [], eggs: [], group: 'none', sort: 'name' }, shared, mine, owner_username: mine ? 'steve' : 'mia' });
const adminRoutes = [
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

const RICH = { box: '.pbox.rdlg.h0d', scrim: '.h0d-scrim', wrap: '.h0-dlgwrap' };
const SHAD = { box: '[role=dialog][data-slot=dialog-content]', scrim: '[data-slot=dialog-overlay]', wrap: null };
const dialogs = [
  { name: 'confirm', path: '/ds', routes: [], opener: 'button:text-is("Delete…")', sel: RICH },
  { name: 'rich', path: '/ds', routes: [], opener: 'button:text-is("Create backup")', sel: RICH },
  { name: 'views', path: '/manage/servers', routes: adminRoutes, opener: '[data-testid=fleet-views] button:text-is("Save or manage")', sel: SHAD },
  { name: 'wizard', path: '/manage/servers', routes: adminRoutes, opener: 'button:text-is("Create server")', sel: SHAD },
];
// expected [enter, exit] animation names on the box, per mode
const EXPECT = {
  'desktop:rich': ['h0d-in', 'h0d-out'],
  'phone:rich': ['sheetup', 'h0d-sheet-out'],
  'desktop:shad': ['h0d-in', 'h0d-out'],
  'phone:shad': ['h0d-in', 'h0d-out'],
  reduce: ['h0d-fade', 'h0d-fade-out'],
};

/** In the page: run `act` at t=0, then sample every frame for `ms`. */
const record = (page, sel, act, ms = 450) =>
  page.evaluate(
    ([s, act, ms]) =>
      new Promise((done) => {
        const out = [];
        const pick = (q) => (q ? document.querySelector(q) : null);
        const look = (el) => {
          if (!el) return null;
          const c = getComputedStyle(el);
          return { state: el.dataset.state ?? null, anim: c.animationName, dur: c.animationDuration, op: Number(c.opacity).toFixed(2), pe: c.pointerEvents };
        };
        const t0 = performance.now();
        if (act.kind === 'click') document.querySelector(act.q).click();
        else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const tick = () => {
          const t = performance.now() - t0;
          const box = pick(s.box);
          out.push({ t: Math.round(t), box: look(box), boxOp: box ? Number(getComputedStyle(box).opacity).toFixed(2) : null, scrim: look(pick(s.scrim)), wrap: look(pick(s.wrap && `${s.wrap}[data-state]`)) });
          if (t < ms) requestAnimationFrame(tick);
          else done(out);
        };
        tick();
      }),
    [sel, act, ms],
  );

const fmt = (x) => (x ? `${x.anim} ${x.dur}` : '-');
const browser = await chromium.launch();
let bad = 0;
for (const reduce of process.env.PART === 'input' ? [] : [false, true]) {
  for (const [width, height, tag] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
    for (const d of dialogs) {
      const o = await open(browser, { theme: 'dark', width, height });
      if (reduce) await o.page.emulateMedia({ reducedMotion: 'reduce' });
      await serve(o.page, d.routes);
      await o.page.route('https://mcjars.app/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"types":{}}' }));
      await o.page.goto(`${ORIGIN}${d.path}`, { waitUntil: 'networkidle' });
      await o.page.locator(d.opener).first().waitFor({ timeout: 20000 });
      await o.page.waitForTimeout(400);
      const kind = d.sel === RICH ? 'rich' : 'shad';
      const [inName, outName] = EXPECT[reduce ? 'reduce' : `${tag}:${kind}`];
      // `:text-is` is Playwright-only; resolve the opener to a unique attribute for the in-page click
      await o.page.locator(d.opener).first().evaluate((el) => el.setAttribute('data-motion-open', ''));
      const enter = await record(o.page, d.sel, { kind: 'click', q: '[data-motion-open]' });
      const firstIn = enter.find((f) => f.box);
      await o.page.waitForTimeout(300);
      const exit = await record(o.page, d.sel, { kind: 'esc' }, 450);
      const at = (ms) => exit.filter((f) => f.t <= ms).at(-1);
      const lastPresent = exit.filter((f) => f.box).at(-1);
      const goneAt = exit.find((f, i) => i > 0 && !f.box && exit[i - 1].box);
      const closing = exit.find((f) => f.box?.state === 'closed');
      const errs = [];
      if (!firstIn || firstIn.box.anim !== inName) errs.push(`enter ${firstIn?.box?.anim} != ${inName}`);
      if (!closing || closing.box.anim !== outName) errs.push(`exit ${closing?.box?.anim} != ${outName}`);
      if (!at(80)?.box) errs.push('gone before 80ms');
      if (at(300)?.box) errs.push('still there at 300ms');
      if (closing && closing.box.pe !== 'none') errs.push(`closing box pointer-events ${closing.box.pe}`);
      if (o.errors.length) errs.push(...o.errors);
      if (errs.length) bad++;
      const mode = `${reduce ? 'reduce ' : 'motion '}${tag.padEnd(7)} ${d.name.padEnd(7)}`;
      console.log(
        mode,
        `| enter box ${fmt(firstIn?.box)} scrim ${fmt(enter.find((f) => f.scrim)?.scrim)}`,
        `| exit box ${fmt(closing?.box)} scrim ${fmt(exit.find((f) => f.scrim?.state === 'closed')?.scrim)} wrap ${fmt(exit.find((f) => f.wrap?.state === 'closed')?.wrap)}`,
        `| @80ms present=${!!at(80)?.box} op=${at(80)?.boxOp} | last present ${lastPresent?.t}ms, gone by ${goneAt?.t}ms | @300ms present=${!!at(300)?.box}`,
        errs.length ? `| FAIL ${errs.join('; ')}` : '| ok',
      );
      await o.ctx.close();
    }
  }
}

// Input during the exit and focus (review of 5817dd3). PART=input runs only these.
// 1. A second Enter within ~60ms of confirming must not confirm again: the gallery's "Create backup" toasts once per run.
// 2. Closing with Esc returns focus to the button that opened the dialog.
// 3. Reopening during the exit mounts a fresh dialog: the destructive confirm focuses Cancel again, and keeps it.
for (const [width, height, tag] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) {
  const o = await open(browser, { theme: 'dark', width, height });
  await serve(o.page, []);
  await o.page.goto(`${ORIGIN}/ds`, { waitUntil: 'networkidle' });
  const errs = [];
  const p = o.page;
  // 1
  await p.locator('button:text-is("Create backup")').first().click();
  const primary = p.locator('.h0d button:text-is("Create backup")');
  await primary.waitFor();
  await p.waitForTimeout(350);
  await primary.focus();
  await p.keyboard.press('Enter');
  await p.waitForTimeout(60);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  const toasts = await p.locator('.toast', { hasText: 'Backup started' }).count();
  if (toasts !== 1) errs.push(`double Enter: ${toasts} toasts`);
  // 2
  const opener = p.locator('button:text-is("Create backup")').first();
  await opener.click();
  await p.locator('.h0d').waitFor();
  await p.waitForTimeout(350);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  const back = await opener.evaluate((el) => document.activeElement === el);
  const backTo = await p.evaluate(() => `${document.activeElement?.tagName} ${document.activeElement?.textContent?.trim().slice(0, 30)}`);
  if (!back) errs.push(`focus after Esc on ${backTo}`);
  // 3
  const del = p.locator('button:text-is("Delete…")').first();
  await del.click();
  await p.locator('.h0d').waitFor();
  await p.waitForTimeout(350);
  const cancelFirst = await p.evaluate(() => document.activeElement?.textContent?.trim());
  await p.keyboard.press('Escape');
  await p.waitForTimeout(40);
  const midExit = await p.locator('.h0-dlgwrap[data-state=closed]').count();
  await del.click();
  await p.waitForTimeout(400);
  const cancelAgain = await p.evaluate(() => document.activeElement?.textContent?.trim());
  if (cancelFirst !== 'Cancel') errs.push(`first open focus ${cancelFirst}`);
  if (!midExit) errs.push('reopen was not during the exit');
  if (cancelAgain !== 'Cancel') errs.push(`reopen focus ${cancelAgain}`);
  if (o.errors.length) errs.push(...o.errors);
  if (errs.length) bad++;
  console.log(`input  ${tag.padEnd(7)}`, `| double Enter toasts=${toasts} | Esc focus -> ${backTo} | reopen mid-exit=${!!midExit} focus first=${cancelFirst} again=${cancelAgain}`, errs.length ? `| FAIL ${errs.join('; ')}` : '| ok');
  await o.ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);

// Builds the design system's Marketplace and Admin components from the live app (owner, 2026-11-30, D-047).
// 1. npm run build, then: cd tools/visual && CAPTURE=<dir> THEME=dark ONLY=<every check named below> ./run.sh app.mjs <shots>
// 2. node tools/ds-site/from-app.mjs <dir>
// Writes design-system/components/<Comp>/preview.html (+ states/<n>-<state>.html), components/market.css and
// components/admin.css (every app rule each set's captures use that bundle.css doesn't already have, in source order),
// and the logos, fonts and cover images the captures point at under assets/app/. READMEs are written by hand.
// Run it again after Marketplace or Admin UI changes.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const DS = join(ROOT, 'design-system/');
const DIST = join(ROOT, 'web/dist/');
const PUBLIC = join(ROOT, 'web/public/');
const [capDir] = process.argv.slice(2);
if (!capDir) throw new Error('usage: node tools/ds-site/from-app.mjs <capture dir>');

/** Component → its main capture and extra states. `only: 'portal'` keeps just the dialog or popover; `shell: true`
 * keeps the whole app frame (sidebar and top bar) instead of only the page. `css` picks the stylesheet (default market). */
export const COMPONENTS = [
  { name: 'MarketplaceHome', summary: 'Marketplace › Discover: the pixel-mosaic hero, kind tiles, the Jars strip, Trending this week and curated sections, with the admin editor.',
    main: 'market', states: [['Editing Discover', 'marketedit'], ['Add a section', 'marketsec', 'portal']] },
  { name: 'MarketBrowse', summary: 'Marketplace › Browse: the console table with server-software, source and category filters, verdicts, votes, bulk select and compare.',
    main: 'marketbrowse', states: [['Row details and selection', 'marketbrowse-sel'], ['Compare', 'marketbrowse-cmp'], ['Add filter', 'marketbrowse-filter'], ['Cards view', 'marketbrowse-cards']] },
  { name: 'MarketJarStack', summary: 'The "Runs on" jar stack: loader icons fanned out, and on hover a grouped compatibility deck that marks your server\'s software and filters Browse on click.',
    main: 'marketjars' },
  { name: 'MarketPresets', summary: 'Marketplace › Presets: preset cards with mosaic covers, and the publish wizard that captures a server into a preset.',
    main: 'marketpresets', states: [['Publish wizard', 'pubwiz', 'portal'], ['Publish wizard, step 2', 'pubwiz2', 'portal']] },
  { name: 'MarketItemPage', summary: 'An add-on\'s page: banner, verdict for your server, description, versions, dependencies, votes, Watch and Save, and the install flow.',
    main: 'marketitem', states: [['Versions', 'marketitem-versions'], ['Dependencies', 'marketitem-deps'], ['Save to collection', 'marketitem-save'], ['Install', 'marketinstall', 'portal']] },
  { name: 'MarketCreator', summary: 'A creator\'s page: profile header, their presets and add-ons, and stats.', main: 'creator' },
  { name: 'MarketLibrary', summary: 'Marketplace › My library: KPI filter tiles, every add-on across your servers with updates and security flags, history and your presets.',
    main: 'marketlib' },
  { name: 'MarketCollections', summary: 'Collections (yours, followed, staff picks) and a collection\'s page with notes.',
    main: 'marketcoll', states: [['A collection', 'marketcollpage']] },
  { name: 'MarketWatching', summary: 'Marketplace › Watching: add-ons you follow and what changed in them.', main: 'marketwatch' },
  { name: 'AdminModeration', summary: 'Admin › Marketplace › Moderation: submissions (flag scan, J/K/A review), reports, blocked and the audit log.',
    main: 'adminmod', states: [['Reviewing a submission', 'adminmod-review']] },
  { name: 'AdminMarketCuration', summary: 'Admin › Marketplace curation: security flags, sources, badges and official presets, in the Marketplace look.',
    main: 'adminflags', states: [['Sources', 'adminsources'], ['Badges', 'r4-badges'], ['Official presets', 'r4-officialpresets']] },
  // Admin, the "Inset" shell (D-041) and its pages
  ...[
    { name: 'AdminOverview', shell: true, summary: 'The admin area (/manage) in the Inset shell, with the Overview dashboard: node health, what needs you, activity.', main: 'admin' },
    { name: 'AdminSidebar', shell: true, summary: 'The Inset sidebar: the panel switcher, node health, Overview · Alerts · Activity, then Manage, H0rizon and Platform groups with counts, and the account; icons only with Ctrl B.',
      main: 'adminservers', states: [['Icons only', 'adminmini']] },
    { name: 'AdminSearch', shell: true, summary: 'Admin search (Ctrl K) across servers, users, nodes and settings, and the Alerts popover from the top bar.',
      main: 'adminsearch', states: [['Alerts', 'adminbell']] },
    { name: 'AdminServerList', summary: 'Admin › Servers: the sentence summary with a status bar, search, Filter, Group and Sort, the table, the floating selection bar and transfers.',
      main: 'adminservers', states: [['Selection bar', 'adminselbar'], ['Transfer', 'admintransfer'], ['Transfer progress', 'admintransfertray']] },
    { name: 'AdminServerDetail', summary: 'Admin › a server: header, power, the Calagopus and H0rizon sides as tabs on one page, and the danger zone.',
      main: 'adminserver', states: [['Network', 'adminsrv-network'], ['Backups', 'adminsrv-backups'], ['Content', 'adminsrv-content'], ['Preset', 'adminsrv-preset'], ['Databases', 'adminsrv-databases'], ['Egg', 'adminsrv-egg'], ['Mounts & devices', 'adminsrv-mounts-devices'], ['Activity', 'adminsrv-activity'], ['Change owner', 'adminowner']] },
    { name: 'AdminCreateServer', summary: 'Create server: a seven-step wizard, one question per step (name, kind, owner, node, software, size, review), with Back and Enter to continue.',
      main: 'admincreate', states: [['Step 2, kind', 'admincreate-s2'], ['Step 3, owner', 'admincreate-s3'], ['Step 4, node', 'admincreate-s4'], ['Step 5, software', 'admincreate-s5'], ['Step 6, size', 'admincreate-s6'], ['Step 7, review', 'admincreate-s7']] },
    { name: 'AdminSettings', summary: 'Admin › Settings: email, servers, rate limits, storage, accounts, branding, email templates and players, each a form page with a save bar.',
      main: 'adminsettings', states: [['Servers', 'adminsettings-servers'], ['Rate limits', 'adminsettings-rates'], ['Storage', 'adminsettings-storage'], ['Accounts', 'adminsettings-acct'], ['Branding', 'adminsettings-brand'], ['Email templates', 'adminsettings-email-tpl'], ['Players', 'adminplayers']] },
    { name: 'AdminDialogs', summary: 'The admin\'s create and edit dialogs: user, mount, database host, device, egg, import egg, egg repository, sign-in provider, backup storage, Wings connect and enroll.',
      main: 'adminusernew', states: [['New mount', 'adminmountnew'], ['Add database host', 'admindbnew'], ['New device', 'admindevnew'], ['New egg', 'adminegg-new'], ['Import egg', 'admineggimport'], ['New repository', 'admineggreponew'], ['New sign-in provider', 'adminoauth-new'], ['Edit backup storage', 'adminbackup-edit'], ['Connect Wings', 'adminnodeconnect'], ['Enrollment command', 'adminnodeenroll']] },
    { name: 'PermissionMatrix', summary: 'Admin › Roles › a role: the admin and server permission groups with select-all per group.', main: 'adminrole' },
    { name: 'AdminUsers', summary: 'Admin › Users: the user table with search, roles, two-step and status.', main: 'adminusers' },
    { name: 'AdminRoles', summary: 'Admin › Roles: roles with their member and permission counts.', main: 'adminroles' },
    { name: 'AdminNodes', summary: 'Admin › Infrastructure › Nodes and a node: health, servers, allocations, backups, logs, databases, settings and its Wings configuration.',
      main: 'adminnodes', states: [['A node', 'adminnode'], ['Settings', 'adminnodesettings'], ['Allocations', 'adminnode-alloc'], ['Backups', 'adminnode-backups'], ['Logs', 'adminnode-logs'], ['Databases', 'adminnode-dbs'], ['Configuration', 'adminnodeconfig']] },
    { name: 'AdminLocations', summary: 'Admin › Infrastructure › Locations.', main: 'adminlocs' },
    { name: 'AdminResources', summary: 'Admin › Infrastructure: mounts (with where they may be used), database hosts, devices and assets.',
      main: 'adminmounts', states: [['Mount allowlist', 'adminallow'], ['Database hosts', 'admindbs'], ['Devices', 'admindevices'], ['Assets', 'adminassets']] },
    { name: 'AdminEggs', summary: 'Admin › Software: eggs by nest, bulk select, an egg (settings, variables, files), egg repositories and egg configurations.',
      main: 'admineggs', states: [['Bulk select', 'admineggs-bulk'], ['An egg', 'adminegg'], ['Egg settings', 'adminegg-settings'], ['New variable', 'adminegg-var'], ['Egg files', 'adminegg-files'], ['Repositories', 'admineggrepos'], ['Eggs in a repository', 'adminrepoeggs'], ['Egg configurations', 'admineggcfg']] },
    { name: 'AdminBackups', summary: 'Admin › Backups: backup storage targets, one target, and backup policies.',
      main: 'adminbackups', states: [['Backup storage', 'adminbackup-detail'], ['Policies', 'r4-policies']] },
    { name: 'AdminAnnouncements', summary: 'Admin › Announcements and one announcement.', main: 'adminanns', states: [['An announcement', 'adminann']] },
    { name: 'AdminSignInProviders', summary: 'Admin › Sign-in providers (OAuth / OpenID Connect), a provider and its role mapping.',
      main: 'adminoauth', states: [['A provider', 'adminoauth-detail'], ['Edit mapping', 'adminoauth-mapping']] },
    { name: 'AdminSelfServe', summary: 'Admin › Self-serve: what people may create on their own, with limits.', main: 'adminselfserve' },
    { name: 'AdminSystem', summary: 'Admin › System: version and health, extensions and database agents.',
      main: 'r4-system', states: [['Extensions', 'adminexts'], ['Database agents', 'r4-dbagents']] },
  ].map((c) => ({ ...c, group: 'Admin', css: 'admin' })),
];

// ONLY=<Comp,…> rebuilds just those components and adds the rules they need to the existing css files, so one
// component can be re-captured without capturing everything again (D-048).
const ONLY = process.env.ONLY?.split(',');
const BUILD = ONLY ? COMPONENTS.filter((c) => ONLY.includes(c.name)) : COMPONENTS;
if (ONLY && BUILD.length !== ONLY.length) throw new Error(`unknown component in ONLY=${process.env.ONLY}`);
const SHEETS = ['index', 'MarketShell', 'MarketPage', 'social', 'ItemPage', 'CreatorPage', 'Library', 'Moderation'];
const load = async (n) => JSON.parse(await readFile(join(capDir, `${n}.json`), 'utf8'));

// --- assets: logos, fonts, generated cover images ---------------------------------------------------------------
const assets = join(DS, 'assets/app/');
if (!ONLY) {
  await rm(join(DS, 'assets/market/'), { recursive: true, force: true }); // the old name, before Admin joined
  await rm(assets, { recursive: true, force: true });
}
await mkdir(join(assets, 'covers'), { recursive: true });
await mkdir(join(assets, 'logos'), { recursive: true });
await mkdir(join(assets, 'fonts'), { recursive: true });
const covers = new Map();
async function cover(uri) {
  const svg = decodeURIComponent(uri.replace(/^data:image\/svg\+xml(;charset=utf-8)?,/, ''));
  const id = createHash('sha256').update(svg).digest('hex').slice(0, 12);
  if (!covers.has(id)) {
    covers.set(id, true);
    await writeFile(join(assets, `covers/${id}.svg`), svg);
  }
  return `assets/app/covers/${id}.svg`;
}
const logos = new Set();
async function html(s) {
  // data:image/svg+xml covers (src="…" or url(&quot;…&quot;)) → files; /logos/x → assets/app/logos/x
  const out = [];
  let last = 0;
  for (const m of s.matchAll(/data:image\/svg\+xml[^"&]*/g)) {
    out.push(s.slice(last, m.index), await cover(m[0]));
    last = m.index + m[0].length;
  }
  out.push(s.slice(last));
  return out
    .join('')
    .replace(/(["'(])\/logos\/([a-z0-9-]+\.(?:png|svg))/g, (_, q, f) => {
      logos.add(f);
      return `${q}assets/app/logos/${f}`;
    })
    .replace(/ href="\/[^"]*"/g, ' href="#"');
}

// --- previews -----------------------------------------------------------------------------------------------------
const used = new Map(); // css name → (sheet.key → { sheet, key, heads, css })
async function page(cap, only, c) {
  const css = c.css ?? 'market';
  if (!used.has(css)) used.set(css, new Map());
  if (c.shell && !cap.shell) throw new Error(`${cap.name}: captured before shell capture existed; capture it again`);
  for (const u of c.shell ? cap.usedShell : cap.used) used.get(css).set(`${u.sheet}|${u.key}`, u);
  const cls = cap.contentClass.replace(/\bh0-in-up\b/, '').trim();
  const body = only === 'portal' ? '' : c.shell ? `<div id="root">${cap.shell}</div>` : `<div class="${cls}">${cap.content}</div>`;
  // popovers and the jar deck are position:fixed at the app's coordinates: shift them by where the content sat (a
  // transformed box holds fixed children). Dialogs are centred, so they stay as they are.
  const { x = 0, y = 0 } = c.shell ? {} : (cap.offset ?? {});
  const portals = cap.portals.map((p) =>
    only === 'portal' || /role="(alert)?dialog"/.test(p) || (!x && !y)
      ? p
      : `<div style="position:absolute;top:0;left:0;width:100%;height:0;transform:translate(${-x}px,${-y}px)">${p}</div>`,
  );
  return html(`${body}\n${portals.join('\n')}`);
}
const header = (c, n, h) =>
  `<!-- @dsCard group="${c.group ?? 'Marketplace'}" height=${h} width=1440 css="${c.css ?? 'market'}" -->\n<!-- Captured from the live app (${c.name}${n ? `, ${n}` : ''}) by tools/ds-site/from-app.mjs; edit the app, then capture again. -->\n`;
for (const c of BUILD) {
  const dir = join(DS, 'components', c.name);
  await mkdir(dir, { recursive: true });
  await rm(join(dir, 'states'), { recursive: true, force: true });
  const main = await load(c.main);
  await writeFile(join(dir, 'preview.html'), `${header(c, '', 900)}${await page(main, undefined, c)}\n`);
  if (c.states?.length) await mkdir(join(dir, 'states'), { recursive: true });
  for (const [n, [label, cap, only]] of (c.states ?? []).entries()) {
    const slug = `${n + 1}-` + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    await writeFile(join(dir, 'states', `${slug}.html`), `${header(c, label, 900)}<!-- @state "${label}" -->\n${await page(await load(cap), only, c)}\n`);
  }
}

// --- manifest.json: groups, summaries and files for the captured components -------------------------------------
const manifestPath = join(DS, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const c of BUILD) {
  const entry = { name: c.name, group: c.group ?? 'Marketplace', summary: c.summary };
  const at = manifest.components.findIndex((x) => x.name === c.name);
  if (at >= 0) manifest.components[at] = entry;
  else manifest.components.push(entry);
  const readme = `components/${c.name}/README.md`;
  if (!manifest.files.includes(readme)) manifest.files.push(readme);
}
for (const css of used.keys()) if (!manifest.files.includes(`components/${css}.css`)) manifest.files.push(`components/${css}.css`);
manifest.components.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
manifest.files.sort();
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

// --- market.css -----------------------------------------------------------------------------------------------------
const fonts = new Map(); // dist file → DS file
const TITLES = {
  market: 'Marketplace (D-046, D-047): every app rule the Marketplace previews use',
  admin: 'Admin (D-041, D-047): every app rule the Admin previews use',
};
let ruleCount = 0;
for (const [name, map] of used) {
const kept = ONLY ? await readFile(join(DS, `components/${name}.css`), 'utf8') : '';
const rules = [...map.values()]
  .filter((u) => !kept.includes(u.css))
  .filter((u) => !/^@font-face\s*\{[^}]*font-family:\s*"Open Sans"/.test(u.css)) // bundle.css loads Open Sans
  .sort((a, b) => {
    const sa = SHEETS.indexOf(a.sheet), sb = SHEETS.indexOf(b.sheet);
    return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb) || a.sheet.localeCompare(b.sheet) || a.key.localeCompare(b.key);
  });
ruleCount += rules.length;
let css = '';
let open = [];
for (const r of rules) {
  let i = 0;
  while (i < open.length && i < r.heads.length && open[i] === r.heads[i]) i++;
  css += '}\n'.repeat(open.length - i);
  for (const h of r.heads.slice(i)) css += `${h} {\n`;
  open = r.heads;
  css += `${r.css.replace(/url\("?\/_h0\/([a-z-]+)-[A-Za-z0-9_-]{8}\.(woff2?)"?\)/g, (_, n, ext) => {
    fonts.set(`${n}.${ext}`, `${n}-`);
    return `url("../assets/app/fonts/${n}.${ext}")`;
  })}\n`;
}
css += '}\n'.repeat(open.length);
if (ONLY) await writeFile(join(DS, `components/${name}.css`), `${kept}${css}`);
else await writeFile(
  join(DS, `components/${name}.css`),
  `/* ${TITLES[name] ?? name} that bundle.css does not already have,\n   captured from the live app by tools/ds-site/from-app.mjs. Load it after tokens.css and bundle.css, only for\n   previews whose @dsCard says css="${name}". Fonts resolve against components/. Do not edit by hand. */\n${css}`,
);
console.log(`components/${name}.css: ${rules.length} rules (${(css.length / 1024).toFixed(0)} KB)`);
}
const distFiles = await readdir(join(DIST, '_h0'));
for (const [name, prefix] of fonts) {
  const ext = name.split('.').pop();
  const src = distFiles.find((f) => new RegExp(`^${prefix}[A-Za-z0-9_-]{8}\\.${ext}$`).test(f));
  if (src) await copyFile(join(DIST, '_h0', src), join(assets, 'fonts', name));
  else console.warn(`font not found in web/dist/_h0: ${name}`);
}
for (const f of logos) await copyFile(join(PUBLIC, 'logos', f), join(assets, 'logos', f));
await copyFile(join(ROOT, 'web/src/fonts/Monocraft-OFL.txt'), join(assets, 'fonts/Monocraft-OFL.txt'));
console.log(`${BUILD.length} components, ${ruleCount} rules, ${covers.size} covers, ${logos.size} logos, ${fonts.size} fonts`);
console.log(`files: ${basename(capDir)}`);

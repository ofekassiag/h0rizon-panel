// Builds the design system's Marketplace components from the live app (owner, 2026-11-30, D-047).
// 1. cd tools/visual && CAPTURE=<dir> THEME=dark ONLY=<the checks below> ./run.sh app.mjs <shots>
// 2. node tools/ds-site/market.mjs <dir>
// Writes design-system/components/<Comp>/preview.html (+ states/<state>.html), components/market.css (every app rule
// the captures use that bundle.css doesn't already have, in source order), and the logos, fonts and cover images the
// captures point at under assets/. READMEs are written by hand. Run it again after the Marketplace changes.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const DS = join(ROOT, 'design-system/');
const DIST = join(ROOT, 'web/dist/');
const PUBLIC = join(ROOT, 'web/public/');
const [capDir] = process.argv.slice(2);
if (!capDir) throw new Error('usage: node tools/ds-site/market.mjs <capture dir>');

/** Component → its main capture and extra states. `only: 'portal'` keeps just the dialog or popover. */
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
  { name: 'AdminMarketCuration', summary: 'Admin › Marketplace curation: featured items, security flags, sources, badges, the Discover layout and official presets.',
    main: 'adminfeatured', states: [['Flags', 'adminflags'], ['Sources', 'adminsources'], ['Badges', 'r4-badges'], ['Discover layout', 'r4-homelayout'], ['Official presets', 'r4-officialpresets']] },
];

const SHEETS = ['index', 'MarketShell', 'MarketPage', 'social', 'ItemPage', 'CreatorPage', 'Library', 'Moderation'];
const load = async (n) => JSON.parse(await readFile(join(capDir, `${n}.json`), 'utf8'));

// --- assets: logos, fonts, generated cover images ---------------------------------------------------------------
const assets = join(DS, 'assets/market/');
await rm(assets, { recursive: true, force: true });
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
  return `assets/market/covers/${id}.svg`;
}
const logos = new Set();
async function html(s) {
  // data:image/svg+xml covers (src="…" or url(&quot;…&quot;)) → files; /logos/x → assets/market/logos/x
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
      return `${q}assets/market/logos/${f}`;
    })
    .replace(/ href="\/[^"]*"/g, ' href="#"');
}

// --- previews -----------------------------------------------------------------------------------------------------
const used = new Map(); // sheet.key → { sheet, key, heads, css }
async function page(cap, only) {
  for (const u of cap.used) used.set(`${u.sheet}|${u.key}`, u);
  const cls = cap.contentClass.replace(/\bh0-in-up\b/, '').trim();
  const body = only === 'portal' ? '' : `<div class="${cls}">${cap.content}</div>`;
  // popovers and the jar deck are position:fixed at the app's coordinates: shift them by where the content sat (a
  // transformed box holds fixed children). Dialogs are centred, so they stay as they are.
  const { x = 0, y = 0 } = cap.offset ?? {};
  const portals = cap.portals.map((p) =>
    only === 'portal' || /role="(alert)?dialog"/.test(p) || (!x && !y)
      ? p
      : `<div style="position:absolute;top:0;left:0;width:100%;height:0;transform:translate(${-x}px,${-y}px)">${p}</div>`,
  );
  return html(`${body}\n${portals.join('\n')}`);
}
const header = (c, n, h) =>
  `<!-- @dsCard group="${c.group ?? 'Marketplace'}" height=${h} width=1440 css="market" -->\n<!-- Captured from the live app (${c.name}${n ? `, ${n}` : ''}) by tools/ds-site/market.mjs; edit the app, then capture again. -->\n`;
for (const c of COMPONENTS) {
  const dir = join(DS, 'components', c.name);
  await mkdir(dir, { recursive: true });
  await rm(join(dir, 'states'), { recursive: true, force: true });
  const main = await load(c.main);
  await writeFile(join(dir, 'preview.html'), `${header(c, '', 900)}${await page(main)}\n`);
  if (c.states?.length) await mkdir(join(dir, 'states'), { recursive: true });
  for (const [n, [label, cap, only]] of (c.states ?? []).entries()) {
    const slug = `${n + 1}-` + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    await writeFile(join(dir, 'states', `${slug}.html`), `${header(c, label, 900)}<!-- @state "${label}" -->\n${await page(await load(cap), only)}\n`);
  }
}

// --- manifest.json: groups, summaries and files for the Marketplace components -------------------------------------
const manifestPath = join(DS, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const c of COMPONENTS) {
  const entry = { name: c.name, group: c.group ?? 'Marketplace', summary: c.summary };
  const at = manifest.components.findIndex((x) => x.name === c.name);
  if (at >= 0) manifest.components[at] = entry;
  else manifest.components.push(entry);
  const readme = `components/${c.name}/README.md`;
  if (!manifest.files.includes(readme)) manifest.files.push(readme);
}
if (!manifest.files.includes('components/market.css')) manifest.files.push('components/market.css');
manifest.components.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
manifest.files.sort();
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

// --- market.css -----------------------------------------------------------------------------------------------------
const fonts = new Map(); // dist file → DS file
const rules = [...used.values()]
  .filter((u) => !/^@font-face\s*\{[^}]*font-family:\s*"Open Sans"/.test(u.css)) // bundle.css loads Open Sans
  .sort((a, b) => {
    const sa = SHEETS.indexOf(a.sheet), sb = SHEETS.indexOf(b.sheet);
    return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb) || a.sheet.localeCompare(b.sheet) || a.key.localeCompare(b.key);
  });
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
    return `url("../assets/market/fonts/${n}.${ext}")`;
  })}\n`;
}
css += '}\n'.repeat(open.length);
const distFiles = await readdir(join(DIST, '_h0'));
for (const [name, prefix] of fonts) {
  const ext = name.split('.').pop();
  const src = distFiles.find((f) => new RegExp(`^${prefix}[A-Za-z0-9_-]{8}\\.${ext}$`).test(f));
  if (src) await copyFile(join(DIST, '_h0', src), join(assets, 'fonts', name));
  else console.warn(`font not found in web/dist/_h0: ${name}`);
}
for (const f of logos) await copyFile(join(PUBLIC, 'logos', f), join(assets, 'logos', f));
await copyFile(join(ROOT, 'web/src/fonts/Monocraft-OFL.txt'), join(assets, 'fonts/Monocraft-OFL.txt'));
await writeFile(
  join(DS, 'components/market.css'),
  `/* Marketplace (D-046, D-047): every app rule the Marketplace previews use that bundle.css does not already have,\n   captured from the live app by tools/ds-site/market.mjs. Load it after tokens.css and bundle.css, only for\n   previews whose @dsCard says css="market". Fonts resolve against components/. Do not edit by hand. */\n${css}`,
);
console.log(`${COMPONENTS.length} components, ${rules.length} rules (${(css.length / 1024).toFixed(0)} KB), ${covers.size} covers, ${logos.size} logos, ${fonts.size} fonts`);
console.log(`files: ${basename(capDir)}`);

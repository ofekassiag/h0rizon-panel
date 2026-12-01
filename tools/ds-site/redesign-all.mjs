// Generates all 81 redesigned & newly-added design-system components in the unified Marketplace / Home / Admin / Create-Server look.
// Writes design-system/components/<Comp>/preview.html (+ states/*.html) and design-system/components/redesign.css (with .h0r- prefix so
// nothing collides with bundle.css), and updates design-system/manifest.json and VERSION.json lastChange.
// Usage: node tools/ds-site/redesign-all.mjs
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ADMIN_PAGES } from './redesign/admin-pages.mjs';
import { DATA_CHARTS } from './redesign/data-charts.mjs';
import { FORMS } from './redesign/forms.mjs';
import { MISSING_APP } from './redesign/missing-app.mjs';
import { OVERLAYS_FLOWS } from './redesign/overlays-flows.mjs';
import { PRIMITIVES } from './redesign/primitives.mjs';
import { SCREENS } from './redesign/screens.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const DS = join(ROOT, 'design-system/');

const ALL = { ...PRIMITIVES, ...FORMS, ...DATA_CHARTS, ...OVERLAYS_FLOWS, ...SCREENS, ...MISSING_APP, ...ADMIN_PAGES };

const pre = (t) => (t === 'ui' ? 'h0r' : `h0r-${t}`);
const prefixHtml = (h) =>
  h.replace(/ class="([^"]*)"/g, (_, v) => ` class="${v.split(/\s+/).filter(Boolean).map(pre).join(' ')}"`);
const prefixCss = (css) =>
  css
    .split(/(url\([^)]*\)|\/\*[\s\S]*?\*\/)/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/\.(-?[a-z_][a-z0-9_-]*)/gi, (m, n) => {
            if (/^h0r(-|$)/.test(n)) return m;
            return `.${pre(n)}`;
          }),
    )
    .join('');

// Lightweight live interaction helper so tabs, segmented controls, kind pills, switches, checkboxes & radio cards respond to clicks in /design/index.html.
const INTERACTIVE = `<script>(function(){document.addEventListener('click',function(e){var t=e.target;if(!t||!t.closest)return;var b=t.closest('.h0r-utabs button,.h0r-seg button,.h0r-kinds .h0r-kind');if(b){b.parentElement.querySelectorAll('.h0r-on').forEach(function(x){x.classList.remove('h0r-on')});b.classList.add('h0r-on');return;}var sw=t.closest('.h0r-sw');if(sw){sw.classList.toggle('h0r-on');return;}var cb=t.closest('.h0r-cb');if(cb){cb.classList.remove('h0r-ind');cb.classList.toggle('h0r-on');cb.innerHTML=cb.classList.contains('h0r-on')?'<svg class="h0r-i" width="12" height="12" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>':'';return;}var rc=t.closest('.h0r-rc');if(rc&&rc.parentElement){rc.parentElement.querySelectorAll(':scope > .h0r-rc.h0r-on').forEach(function(x){x.classList.remove('h0r-on')});rc.classList.add('h0r-on');return;}var mi=t.closest('.h0r-mit');if(mi&&mi.parentElement){mi.parentElement.querySelectorAll(':scope > .h0r-mit.h0r-on').forEach(function(x){x.classList.remove('h0r-on')});mi.classList.add('h0r-on');}});})();</script>`;

const header = (name, c, state) =>
  `<!-- @dsCard group="${c.group}" height=${c.height} width=${c.width} css="redesign" -->\n<!-- Built by tools/ds-site/redesign-all.mjs (${name}${state ? `, ${state}` : ''}); edit tools/ds-site/redesign/, then run again. -->\n`;

const rawCss = await readFile(join(ROOT, 'tools/ds-site/redesign/redesign.css'), 'utf8');
await writeFile(join(DS, 'components/redesign.css'), prefixCss(rawCss));

const manifestPath = join(DS, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

let count = 0;
let stateCount = 0;
for (const [name, fn] of Object.entries(ALL)) {
  const c = fn();
  const dir = join(DS, 'components', name);
  await mkdir(dir, { recursive: true });
  await rm(join(dir, 'states'), { recursive: true, force: true });
  await writeFile(join(dir, 'preview.html'), `${header(name, c)}${prefixHtml(c.main.trim())}\n${INTERACTIVE}\n`);
  if (c.states?.length) {
    await mkdir(join(dir, 'states'), { recursive: true });
    for (const [n, [label, html]] of c.states.entries()) {
      const slug = `${n + 1}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
      await writeFile(
        join(dir, 'states', `${slug}.html`),
        `${header(name, c, label)}<!-- @state "${label}" -->\n${prefixHtml(html.trim())}\n${INTERACTIVE}\n`,
      );
      stateCount++;
    }
  }
  const at = manifest.components.findIndex((x) => x.name === name);
  const entry = { name, group: c.group, summary: c.summary };
  if (at >= 0) manifest.components[at] = entry;
  else manifest.components.push(entry);
  count++;
}

if (!manifest.files.includes('components/redesign.css')) manifest.files.push('components/redesign.css');
manifest.files.sort();
manifest.components.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const versionPath = join(DS, 'VERSION.json');
const version = JSON.parse(await readFile(versionPath, 'utf8'));
version.lastChange = `Full design system unification + 8 missing app screens (${count} redesigned/added components, ${stateCount} interactive states, 124/124 unified in Dark/Light/Charcoal & responsive). 2026-12-01.`;
await writeFile(versionPath, `${JSON.stringify(version, null, 2)}\n`);

console.log(`Generated ${count} components (${stateCount} extra states) into design-system/components/ and components/redesign.css.`);

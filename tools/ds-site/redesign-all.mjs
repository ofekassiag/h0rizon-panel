// Generates all 72 remaining design-system components in the unified Marketplace / Home / Admin / Create-Server look.
// Writes design-system/components/<Comp>/preview.html and design-system/components/redesign.css (with .h0r- prefix so
// nothing collides with bundle.css), and updates design-system/manifest.json and VERSION.json lastChange.
// Usage: node tools/ds-site/redesign-all.mjs
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATA_CHARTS } from './redesign/data-charts.mjs';
import { FORMS } from './redesign/forms.mjs';
import { OVERLAYS_FLOWS } from './redesign/overlays-flows.mjs';
import { PRIMITIVES } from './redesign/primitives.mjs';
import { SCREENS } from './redesign/screens.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const DS = join(ROOT, 'design-system/');

const ALL = { ...PRIMITIVES, ...FORMS, ...DATA_CHARTS, ...OVERLAYS_FLOWS, ...SCREENS };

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

const header = (name, c) =>
  `<!-- @dsCard group="${c.group}" height=${c.height} width=${c.width} css="redesign" -->\n<!-- Built by tools/ds-site/redesign-all.mjs (${name}); edit tools/ds-site/redesign/, then run again. -->\n`;

const rawCss = await readFile(join(ROOT, 'tools/ds-site/redesign/redesign.css'), 'utf8');
await writeFile(join(DS, 'components/redesign.css'), prefixCss(rawCss));

const manifestPath = join(DS, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

let count = 0;
for (const [name, fn] of Object.entries(ALL)) {
  const c = fn();
  const dir = join(DS, 'components', name);
  await mkdir(dir, { recursive: true });
  await rm(join(dir, 'states'), { recursive: true, force: true });
  await writeFile(join(dir, 'preview.html'), `${header(name, c)}${prefixHtml(c.main.trim())}\n`);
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
version.lastChange = `Full design system unification: all ${count} remaining components redesigned in the Marketplace / Home / Admin / Create-Server look (components/redesign.css, 115/115 unified). 2026-12-01.`;
await writeFile(versionPath, `${JSON.stringify(version, null, 2)}\n`);

console.log(`Generated ${count} redesigned components into design-system/components/ and components/redesign.css.`);

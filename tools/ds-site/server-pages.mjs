// Writes the server pages in the Marketplace look (owner, 2026-11-30, D-048) into the design system:
// design-system/components/<Comp>/preview.html (+ states/<n>-<state>.html) and components/server.css, and updates
// manifest.json. Sources: tools/ds-site/server/{pages.mjs,parts.mjs,server.css}. READMEs are written by hand.
// Usage: node tools/ds-site/server-pages.mjs
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PAGES } from './server/pages.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const DS = join(ROOT, 'design-system/');
// Every class gets the h0sv- prefix (the root .sv becomes .h0sv), so nothing collides with bundle.css, which has
// its own .sv, .tile, .kv and more. Sources use the short names.
const pre = (t) => (t === 'sv' ? 'h0sv' : `h0sv-${t}`);
const prefixHtml = (h) => h.replace(/ class="([^"]*)"/g, (_, v) => ` class="${v.split(/\s+/).filter(Boolean).map(pre).join(' ')}"`);
const prefixCss = (css) =>
  css
    .split(/(url\([^)]*\)|\/\*[\s\S]*?\*\/)/)
    .map((part, i) => (i % 2 ? part : part.replace(/\.(-?[a-z_][a-z0-9_-]*)/gi, (_, n) => `.${pre(n)}`)))
    .join('');
const header = (name, c, state) =>
  `<!-- @dsCard group="${c.group}" height=${c.height} width=${c.width} css="server" -->\n<!-- Built by tools/ds-site/server-pages.mjs (D-048, ${name}${state ? `, ${state}` : ''}); edit tools/ds-site/server/, then build again. -->\n`;

await writeFile(join(DS, 'components/server.css'), prefixCss(await readFile(join(ROOT, 'tools/ds-site/server/server.css'), 'utf8')));
const manifestPath = join(DS, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const [name, fn] of Object.entries(PAGES)) {
  const c = fn();
  const dir = join(DS, 'components', name);
  await rm(join(dir, 'states'), { recursive: true, force: true });
  await writeFile(join(dir, 'preview.html'), `${header(name, c)}${prefixHtml(c.main)}\n`);
  if (c.states?.length) await mkdir(join(dir, 'states'), { recursive: true });
  for (const [n, [label, html]] of (c.states ?? []).entries()) {
    const slug = `${n + 1}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    await writeFile(join(dir, 'states', `${slug}.html`), `${header(name, c, label)}<!-- @state "${label}" -->\n${prefixHtml(html)}\n`);
  }
  const at = manifest.components.findIndex((x) => x.name === name);
  const entry = { name, group: c.group, summary: c.summary };
  if (at >= 0) manifest.components[at] = entry;
  else manifest.components.push(entry);
  console.log(`${name}: ${c.width}×${c.height}, ${c.states?.length ?? 0} states`);
}
if (!manifest.files.includes('components/server.css')) manifest.files.push('components/server.css');
manifest.files.sort();
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

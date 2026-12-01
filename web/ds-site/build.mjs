// The design system site at /design (owner, 2026-11-30, D-047): copies the repo's design-system/ folder into
// web/dist/design/ unchanged, adds the viewer (index.html, viewer.css, viewer.js) and design/index.json, the list
// the viewer reads: every component with its group, summary, README, preview card size and states.
// Run by the `dsSite` plugin in vite.config.ts after `vite build`; the page is public, like the zip it shows.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
export async function buildDsSite(dist) {
  const DS = join(here, '../../design-system/');
  const out = join(dist, 'design/');
  await stat(join(DS, 'manifest.json')); // fails the build when design-system/ is missing (Dockerfile copies it)
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(DS, out, { recursive: true });
  for (const f of ['index.html', 'viewer.css', 'viewer.js']) await cp(join(here, f), join(out, f));

  const manifest = JSON.parse(await readFile(join(DS, 'manifest.json'), 'utf8'));
  const summaries = new Map(manifest.components.map((c) => [c.name, c]));
  const version = JSON.parse(await readFile(join(DS, 'VERSION.json'), 'utf8'));
  const components = [];
  for (const name of (await readdir(join(DS, 'components'), { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()) {
    const dir = join(DS, 'components', name);
    const files = await readdir(dir);
    if (!files.includes('preview.html')) continue;
    const head = (await readFile(join(dir, 'preview.html'), 'utf8')).slice(0, 400);
    const card = /@dsCard([^>]*)-->/.exec(head)?.[1] ?? '';
    const attr = (k) => new RegExp(`${k}="?([^"\\s]+)"?`).exec(card)?.[1];
    const states = files.includes('states')
      ? await Promise.all(
          (await readdir(join(dir, 'states')))
            .filter((f) => f.endsWith('.html'))
            .sort()
            .map(async (f) => {
              const s = (await readFile(join(dir, 'states', f), 'utf8')).slice(0, 600);
              return {
                label: /@state "([^"]+)"/.exec(s)?.[1] ?? f.replace(/\.html$/, ''),
                file: `components/${name}/states/${f}`,
              };
            }),
        )
      : [];
    components.push({
      name,
      group: attr('group') ?? summaries.get(name)?.group ?? 'Other',
      summary: summaries.get(name)?.summary ?? '',
      height: Number(attr('height') ?? 500),
      width: attr('width') ? Number(attr('width')) : null,
      css: attr('css') ?? null,
      readme: files.includes('README.md') ? await readFile(join(dir, 'README.md'), 'utf8') : '',
      preview: `components/${name}/preview.html`,
      states,
    });
  }
  const readme = await readFile(join(DS, 'README.md'), 'utf8');
  await writeFile(
    join(out, 'index.json'),
    JSON.stringify({ name: manifest.name, lastChange: version.lastChange, readme, components }),
  );
  return components.length;
}

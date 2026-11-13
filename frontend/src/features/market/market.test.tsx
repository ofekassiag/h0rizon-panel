import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { searchQuery } from '@/lib/marketCatalog';
import { checkCompat, hitCompat, loadersFor, type TargetProfile } from './compat';
import { renderSafe, SafeMarkdown, safeUrl } from './SafeMarkdown';
import { softwareFromEgg } from './targets';

const paper: TargetProfile = {
  serverId: 's',
  serverName: 'Main',
  instance: 'survival',
  instanceName: 'Survival',
  root: '/instances/survival',
  software: 'paper',
  version: '1.21.4',
  active: true,
};
const fabric: TargetProfile = {
  ...paper,
  instance: 'mods',
  instanceName: 'Mods',
  root: '/instances/mods',
  software: 'fabric',
};

const v = (o: Partial<Parameters<typeof checkCompat>[1][number]> = {}) => ({
  id: o.id ?? 'v1',
  name: o.name ?? '1.0',
  version_number: o.version_number ?? '1.0',
  version_type: o.version_type ?? 'release',
  game_versions: o.game_versions ?? ['1.21.4'],
  loaders: o.loaders ?? ['paper'],
  date_published: o.date_published ?? '2026-11-01T00:00:00Z',
  files: o.files ?? [
    {
      url: 'https://cdn.modrinth.com/x.jar',
      filename: 'x.jar',
      size: 10,
      primary: true,
      hashes: { sha512: 'a'.repeat(128) },
    },
  ],
  dependencies: o.dependencies ?? [],
  unavailable: o.unavailable ?? null,
});

describe('SafeMarkdown', () => {
  it('keeps formatting and https links, drops scripts, handlers and javascript: URLs', () => {
    const { container } = render(
      <SafeMarkdown
        text={
          '# Title\n\n**bold** [ok](https://example.com) [bad](javascript:alert(1))\n\n<script>alert(1)</script><img src="x" onerror="alert(1)"><img src="https://cdn.example/a.png" onload="x()">\n\n<iframe src="https://www.youtube.com/embed/x"></iframe><style>body{}</style>'
        }
      />,
    );
    expect(container.querySelector('script, style, iframe')).toBeNull();
    expect(container.querySelector('h3')?.textContent).toBe('Title'); // h1 shifted down
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('https://example.com/');
    expect(links.some((l) => l?.startsWith('javascript'))).toBe(false);
    const imgs = [...container.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['https://cdn.example/a.png']);
    expect(imgs[0]?.getAttribute('onload')).toBeNull();
    expect(container.innerHTML).not.toMatch(/on(error|load)=/);
    expect(screen.getByText(/Embedded content: www.youtube.com/)).toBeInTheDocument();
    expect(screen.getByText('bad')).toBeInTheDocument(); // text kept, link dropped
  });

  it('renders provider HTML (CurseForge) through the same allowlist and escapes plain text', () => {
    const { container } = render(
      <SafeMarkdown
        text={'<center><p style="color:red">Hi</p><form><input></form></center>'}
        format="html"
      />,
    );
    expect(container.querySelector('p')?.getAttribute('style')).toBeNull();
    expect(container.querySelector('form, input')).toBeNull();
    const t = render(<SafeMarkdown text={'<b>not bold</b>\n\nnext'} format="text" />);
    expect(t.container.querySelector('b')).toBeNull();
    expect(t.container.textContent).toContain('<b>not bold</b>');
  });

  it('safeUrl only allows absolute https', () => {
    expect(safeUrl('https://a.b/c')).toBe('https://a.b/c');
    expect(safeUrl('http://a.b')).toBeNull();
    expect(safeUrl('/relative')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
    expect(renderSafe('   ')).toBeNull();
  });
});

describe('compat', () => {
  it('knows which loaders a target runs', () => {
    expect(loadersFor('plugin', 'purpur')).toEqual(['purpur', 'paper', 'spigot', 'bukkit']);
    expect(loadersFor('mod', 'quilt')).toEqual(['quilt', 'fabric']);
    expect(loadersFor('plugin', 'fabric')).toEqual([]);
    expect(loadersFor('datapack', 'vanilla')).toBeNull();
  });

  it('picks the newest compatible release', () => {
    const c = checkCompat(
      'plugin',
      [
        v({ id: 'old', date_published: '2026-01-01' }),
        v({ id: 'new', date_published: '2026-10-01' }),
        v({ id: 'beta', version_type: 'beta', date_published: '2026-11-01' }),
      ],
      paper,
    );
    expect(c.status).toBe('compatible');
    expect(c.best?.id).toBe('new');
  });

  it('explains a wrong-software target and offers a new instance', () => {
    const c = checkCompat('mod', [v({ loaders: ['fabric'] })], paper);
    expect(c.status).toBe('incompatible');
    expect(c.reasons[0]).toMatch(/Paper, which can't load mods/);
    expect(c.fixes).toContainEqual(
      expect.objectContaining({ kind: 'new-instance', software: 'fabric', version: '1.21.4' }),
    );
  });

  it('offers another version or a matching instance when the Minecraft version is missing', () => {
    const c = checkCompat('plugin', [v({ id: 'x', game_versions: ['1.20.6'] })], paper);
    expect(c.status).toBe('incompatible');
    expect(c.reasons[0]).toMatch(/No version supports Minecraft 1.21.4/);
    expect(c.fixes.map((f) => f.kind)).toEqual(['other-version', 'new-instance']);
  });

  it('flags required dependencies and updates', () => {
    const deps = checkCompat(
      'mod',
      [v({ loaders: ['fabric'], dependencies: [{ project_id: 'P7dR8mSH', dependency_type: 'required' }] })],
      fabric,
    );
    expect(deps.status).toBe('needs_deps');
    const upd = checkCompat(
      'plugin',
      [v({ id: 'new', date_published: '2026-10-01' }), v({ id: 'old', date_published: '2026-01-01' })],
      paper,
      { installedVersionId: 'old' },
    );
    expect(upd.status).toBe('outdated');
  });

  it('refuses non-proxy content on proxies and reports unavailable files', () => {
    expect(checkCompat('mod', [v()], { ...paper, software: 'velocity' }).status).toBe('incompatible');
    const c = checkCompat(
      'plugin',
      [v({ files: [], unavailable: 'The author forbids third-party downloads.' })],
      paper,
    );
    expect(c.reasons).toContain('The author forbids third-party downloads.');
  });

  it('judges hits from their listed loaders and versions', () => {
    expect(hitCompat('plugin', { categories: ['fabric'], versions: ['1.21.4'] }, paper)).toBe('incompatible');
    expect(hitCompat('plugin', { categories: ['paper', 'utility'], versions: ['1.21.4'] }, paper)).toBe(
      'compatible',
    );
    expect(hitCompat('plugin', { versions: ['1.20.1'] }, paper)).toBe('incompatible');
    expect(hitCompat('plugin', {}, null)).toBe('unknown');
  });
});

describe('catalog helpers', () => {
  it('builds search queries without empty params', () => {
    expect(
      searchQuery({
        category: 'mod',
        q: ' sodium ',
        loaders: ['fabric'],
        gameVersion: '1.21.4',
        sort: 'downloads',
        offset: 20,
      }),
    ).toBe('category=mod&q=sodium&loaders=fabric&game_version=1.21.4&sort=downloads&offset=20');
    expect(searchQuery({ category: 'plugin', sort: 'relevance' })).toBe('category=plugin');
  });

  it('guesses software from egg names, longest first', () => {
    expect(softwareFromEgg('NeoForge 1.21')).toBe('neoforge');
    expect(softwareFromEgg('Paper')).toBe('paper');
    expect(softwareFromEgg('Something')).toBeNull();
  });

  it('returns null on 404 so pages can fall back to the v0.5 browser', async () => {
    const { getCategories, getDetail } = await import('@/lib/marketCatalog');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"errors":["not found"]}', { status: 404 })),
    );
    await expect(getCategories()).resolves.toBeNull();
    await expect(getDetail('modrinth', 'abc')).resolves.toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"errors":["Modrinth could not be reached"]}', { status: 502 })),
    );
    await expect(getDetail('modrinth', 'abc')).rejects.toThrow(/Modrinth could not be reached/);
    vi.unstubAllGlobals();
  });
});

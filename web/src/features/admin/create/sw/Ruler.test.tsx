import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { server as msw } from '@/test/msw';
import { defaultSw, emptyLists, type Sw, SwCtx, type SwLists } from '../model';
import { findVersion, Ruler, TimeRuler } from './Ruler';

const T = { timeout: 3000 };

// the modpack list asks every source: answer the ones a test doesn't care about with an empty page
beforeEach(() => {
  msw.use(
    http.get('*/api/client/h0rizon/market/:provider/search', () =>
      HttpResponse.json({ hits: [], total_hits: 0, offset: 0 }),
    ),
  );
});

function Timeline({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState('1.21');
  return (
    <TimeRuler
      versions={['1.19.4', '1.20.1', '1.20.4', '1.21']}
      value={v}
      onChange={(x) => {
        setV(x);
        onChange(x);
      }}
    />
  );
}

describe('TimeRuler', () => {
  it('steps through every version with the arrow keys, Home and End', async () => {
    render(<Timeline />);
    const r = screen.getByRole('slider', { name: 'Version' });
    expect(r).toHaveAttribute('aria-valuetext', '1.21');
    r.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(r).toHaveAttribute('aria-valuetext', '1.20.4');
    await userEvent.keyboard('{Home}');
    expect(r).toHaveAttribute('aria-valuetext', '1.19.4');
    await userEvent.keyboard('{ArrowLeft}');
    expect(r).toHaveAttribute('aria-valuetext', '1.19.4');
    await userEvent.keyboard('{End}');
    expect(r).toHaveAttribute('aria-valuetext', '1.21');
  });

  it('typing a version jumps to it: the exact one, else the newest that starts with it', async () => {
    render(<Timeline />);
    const r = screen.getByRole('slider', { name: 'Version' });
    r.focus();
    await userEvent.keyboard('1.20.1');
    expect(r).toHaveAttribute('aria-valuetext', '1.20.1');
    await userEvent.keyboard('{Backspace}{Backspace}');
    // "1.20" → the newest 1.20.x
    expect(r).toHaveAttribute('aria-valuetext', '1.20.4');
  });

  it('findVersion', () => {
    const v = ['1.19.4', '1.20.1', '1.20.4', '26.3-rc-3'];
    expect(findVersion(v, '1.20')).toBe(2);
    expect(findVersion(v, '1.20.1')).toBe(1);
    expect(findVersion(v, '26')).toBe(3);
    expect(findVersion(v, '9')).toBe(-1);
  });

  it('dragging moves the timeline under the pointer: dragging right goes back in time', () => {
    const seen: string[] = [];
    render(<Timeline onChange={(v) => seen.push(v)} />);
    const r = screen.getByRole('slider', { name: 'Version' });
    r.setPointerCapture = () => {};
    // the step is at least 56px: 130px to the right is two versions older
    fireEvent.pointerDown(r, { button: 0, clientX: 300, pointerId: 1 });
    fireEvent.pointerMove(r, { clientX: 430, pointerId: 1 });
    fireEvent.pointerUp(r, { clientX: 430, pointerId: 1 });
    expect(seen.at(-1)).toBe('1.20.1');
  });
});

function Harness({ lists, start }: { lists?: Partial<SwLists>; start?: Partial<Sw> }) {
  const [sw, setSw] = useState<Sw>({ ...defaultSw(), ...start });
  return (
    <QueryClientProvider client={new QueryClient()}>
      <SwCtx.Provider value={{ ...emptyLists(), ...lists }}>
        <Ruler sw={sw} set={(p) => setSw((x) => ({ ...x, ...p }))} name="hub" />
        <output data-testid="sw">{JSON.stringify(sw)}</output>
      </SwCtx.Provider>
    </QueryClientProvider>
  );
}
const state = () => JSON.parse(screen.getByTestId('sw').textContent ?? '{}') as Sw;

describe('Ruler', () => {
  it('picks a software by its logo and shows its version on the readout', async () => {
    render(
      <Harness
        lists={{
          RELEASES: [
            { id: '1.21.4', date: '2 days ago', java: 21 },
            { id: '1.20.1', date: 'a year ago', java: 17 },
          ],
        }}
        start={{ version: '1.21.4' }}
      />,
    );
    expect(screen.getByRole('slider', { name: 'Version' })).toHaveAttribute('aria-valuetext', '1.21.4');
    expect(screen.getByText(/Java 21/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fabric' }));
    expect(state()).toMatchObject({ tile: 'fabric', type: 'modded', version: '' });
  });

  it('the start switch and the jars answer the arrow keys', async () => {
    render(<Harness />);
    screen.getByRole('radio', { name: 'Software' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Modpack' })).toHaveFocus();
    expect(state().start).toBe('modpack');
    await userEvent.keyboard('{ArrowLeft}');
    expect(state().start).toBe('software');
    screen.getByRole('button', { name: 'Paper' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Purpur' })).toHaveFocus();
    expect(state().tile).toBe('purpur');
    await userEvent.keyboard('{End}');
    expect(state().tile).toBe('waterfall');
  });

  it('starts from a Modrinth modpack: its newest version picks the loader and Minecraft version', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        HttpResponse.json({
          hits: [
            {
              project_id: 'p1',
              slug: 'cobblemon',
              title: 'Cobblemon Official',
              description: 'Pokémon in Minecraft',
              author: 'cobble',
              downloads: 1_200_000,
            },
          ],
          total_hits: 1,
          offset: 0,
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/projects/p1/versions', () =>
        HttpResponse.json({
          versions: [
            {
              id: 'v9',
              version_number: '1.6.1',
              loaders: ['fabric'],
              game_versions: ['1.21.1'],
              files: [{ url: 'https://cdn.modrinth.com/x.mrpack', filename: 'x.mrpack', size: 1 }],
            },
          ],
        }),
      ),
    );
    render(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'Modpack' }));
    await userEvent.click(await screen.findByRole('button', { name: /Cobblemon Official/ }, T));
    await waitFor(() => expect(state().pack).toMatchObject({ software: 'fabric', version: '1.21.1' }), T);
    expect(state()).toMatchObject({
      start: 'modpack',
      pack: { provider: 'modrinth', project_id: 'p1', version_id: 'v9' },
    });
    expect(screen.getByText(/Fabric 1\.21\.1 · pack 1\.6\.1/)).toBeInTheDocument();
  });

  it('a proxy draws its network: connect a server and make it where players land', async () => {
    const net = (id: string, name: string) => ({
      id,
      name,
      software: 'H0rizon',
      up: true,
      address: `10.0.0.1:${id}`,
      startup: null,
      egg: 'H0rizon',
    });
    render(
      <Harness
        lists={{
          NETWORK: [net('a', 'survival'), net('b', 'creative')],
          RELEASES: [{ id: '3.4.0', date: '' }],
        }}
        start={{ type: 'proxy', tile: 'velocity', version: '3.4.0', shown: ['a', 'b'] }}
      />,
    );
    expect(screen.getByText('Connect at least one server.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Connect survival' }));
    await userEvent.click(screen.getByRole('button', { name: 'Connect creative' }));
    expect(state().connect).toEqual(['a', 'b']);
    await userEvent.click(screen.getAllByRole('button', { name: /land/ })[1]!);
    expect(state().connect).toEqual(['b', 'a']);
  });
});

describe('Ruler modpack sources', () => {
  const hit = (id: string, title: string) => ({
    project_id: id,
    slug: id,
    title,
    description: 'A pack',
    author: 'someone',
    downloads: 10,
  });
  const page = (hits: unknown[]) => HttpResponse.json({ hits, total_hits: hits.length, offset: 0 });

  it('one search asks every source and lists their packs together, each labelled', async () => {
    const seen: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/:provider/search', ({ params, request }) => {
        const u = new URL(request.url).searchParams;
        seen.push(`${params.provider}:${u.get('category')}:${u.get('q') ?? ''}`);
        return page([hit(`${params.provider}-1`, `${params.provider} pack`)]);
      }),
    );
    render(<Harness start={{ start: 'modpack' }} />);
    for (const n of ['modrinth', 'curseforge', 'ftb', 'atlauncher']) {
      expect(await screen.findByRole('button', { name: new RegExp(`${n} pack`) }, T)).toBeInTheDocument();
    }
    expect(screen.queryByRole('radiogroup', { name: 'Modpack source' })).toBeNull();
    expect(screen.getByRole('button', { name: /ftb pack.*from FTB/ })).toBeInTheDocument();
    for (const n of ['Modrinth', 'CurseForge', 'FTB', 'ATLauncher'])
      expect(screen.getByText(n)).toBeInTheDocument();
    expect(seen.sort()).toEqual([
      'atlauncher:modpack:',
      'curseforge:modpack:',
      'ftb:modpack:',
      'modrinth:modpack:',
    ]);
    seen.length = 0;
    await userEvent.type(screen.getByRole('textbox', { name: 'Search modpacks' }), 'sky');
    await waitFor(() => expect(seen.length).toBe(4), T);
    expect(seen.sort()).toEqual([
      'atlauncher:modpack:sky',
      'curseforge:modpack:sky',
      'ftb:modpack:sky',
      'modrinth:modpack:sky',
    ]);
  });

  it('sources are interleaved, so no source buries another', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        page([hit('m1', 'Mod A'), hit('m2', 'Mod B')]),
      ),
      http.get('*/api/client/h0rizon/market/ftb/search', () =>
        page([hit('f1', 'Ftb A'), hit('f2', 'Ftb B')]),
      ),
    );
    render(<Harness start={{ start: 'modpack' }} />);
    await screen.findByRole('button', { name: /Ftb B/ }, T);
    const group = screen.getByRole('group', { name: 'Modpacks' });
    const names = [...group.querySelectorAll('button[aria-pressed]')].map(
      (b) => b.textContent?.match(/(Mod|Ftb) [AB]/)?.[0],
    );
    expect(names).toEqual(['Mod A', 'Ftb A', 'Mod B', 'Ftb B']);
  });

  it('Technic is a link to its site in the upload popover and is never asked', async () => {
    const urls: string[] = [];
    const on = ({ request }: { request: Request }) => urls.push(request.url);
    msw.events.on('request:start', on);
    try {
      render(<Harness start={{ start: 'modpack' }} />);
      await screen.findByText('No modpacks found.', undefined, T);
      await userEvent.click(screen.getByRole('button', { name: 'Upload zip' }));
      const a = await screen.findByRole('link', { name: /Browse Technic/ }, T);
      expect(a).toHaveAttribute('href', 'https://www.technicpack.net/modpacks');
      expect(a).toHaveAttribute('target', '_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
      expect(screen.getByText(/Technic blocks this server/)).toBeInTheDocument();
      expect(urls.some((u) => u.includes('technic'))).toBe(false);
    } finally {
      msw.events.removeListener('request:start', on);
    }
  });

  it('“View in marketplace” opens our item page in a new tab and does not pick the pack', async () => {
    msw.use(http.get('*/api/client/h0rizon/market/modrinth/search', () => page([hit('p1', 'Cobblemon')])));
    render(<Harness start={{ start: 'modpack' }} />);
    const a = await screen.findByRole('link', { name: 'View Cobblemon in marketplace' }, T);
    expect(a).toHaveAttribute('href', '/market/modrinth/p1');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
    // jsdom can't open tabs: stop the navigation, the click must still not reach the card
    a.addEventListener('click', (e) => e.preventDefault());
    await userEvent.click(a);
    a.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(state().pack).toBeNull();
    expect(screen.getByRole('button', { name: /Cobblemon/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('the picked pack’s readout links to the marketplace too', async () => {
    msw.use(http.get('*/api/client/h0rizon/market/ftb/search', () => page([])));
    render(
      <Harness
        start={{
          start: 'modpack',
          pack: {
            provider: 'ftb',
            project_id: '79',
            title: 'FTB Skies',
            version_id: '1',
            version_number: '1.0',
            software: 'forge',
            version: '1.20.1',
          },
        }}
      />,
    );
    expect(screen.getByRole('link', { name: 'View FTB Skies in marketplace' })).toHaveAttribute(
      'href',
      '/market/ftb/79',
    );
    await screen.findByText('No modpacks found.', undefined, T);
  });

  it('an FTB pack without files is picked: the server resolves its file list', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/market/ftb/search', () => page([hit('79', 'FTB Skies')])),
      http.get('*/api/client/h0rizon/market/ftb/projects/79/versions', () =>
        HttpResponse.json({
          versions: [
            { id: '100', version_number: '1.2', loaders: ['forge'], game_versions: ['1.20.1'], files: [] },
          ],
        }),
      ),
    );
    render(<Harness start={{ start: 'modpack', pack: null }} />);
    await userEvent.click(await screen.findByRole('button', { name: /FTB Skies/ }, T));
    await waitFor(
      () =>
        expect(state().pack).toMatchObject({
          provider: 'ftb',
          project_id: '79',
          version_id: '100',
          software: 'forge',
          version: '1.20.1',
        }),
      T,
    );
  });

  it('a source that fails is named under the list and the others still show', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () => page([hit('p1', 'Cobblemon')])),
      http.get('*/api/client/h0rizon/market/curseforge/search', () =>
        HttpResponse.json({ errors: ['CurseForge is not set up on this panel'] }, { status: 409 }),
      ),
    );
    render(<Harness start={{ start: 'modpack' }} />);
    expect(
      await screen.findByText('CurseForge: CurseForge is not set up on this panel', undefined, T),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cobblemon/ })).toBeInTheDocument();
  });
});

/** Puts a file in the hidden input the way the OS dialog does (userEvent.upload clicks the input first, which a
 * popover reads as a pointer-down outside it). */
async function choose(input: HTMLInputElement, f: File) {
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  fireEvent.change(input);
  await new Promise((r) => setTimeout(r, 0));
}

describe('Ruler modpack upload', () => {
  /** A store-only zip of empty files with these names (local headers, central directory, end record). */
  function zipOf(names: string[], fileName: string): File {
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const n of names) {
      const name = enc.encode(n);
      const local = new Uint8Array(30 + name.length);
      new DataView(local.buffer).setUint32(0, 0x04034b50, true);
      new DataView(local.buffer).setUint16(26, name.length, true);
      local.set(name, 30);
      parts.push(local);
      const c = new Uint8Array(46 + name.length);
      const cv = new DataView(c.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      c.set(name, 46);
      central.push(c);
      offset += local.length;
    }
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, names.length, true);
    ev.setUint16(10, names.length, true);
    ev.setUint32(
      12,
      central.reduce((a, c) => a + c.length, 0),
      true,
    );
    ev.setUint32(16, offset, true);
    return new File([...parts, ...central, end] as BlobPart[], fileName, { type: 'application/zip' });
  }
  const versions = (ids: string[]) =>
    HttpResponse.json({
      success: true,
      builds: Object.fromEntries(
        ids.map((id) => [id, { type: 'RELEASE', java: 17, created: '2024-01-01', latest: { id: 1 } }]),
      ),
    });
  const pick = (f: File) => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    return choose(input, f);
  };

  it('a server pack zip names its loader and Minecraft version, and replaces a picked pack', async () => {
    msw.use(http.get('https://mcjars.app/api/v2/builds/FORGE', () => versions(['1.20.1', '1.19.2'])));
    render(
      <Harness
        start={{
          start: 'modpack',
          pack: {
            provider: 'modrinth',
            project_id: 'p1',
            title: 'Cobblemon',
            version_id: 'v1',
            version_number: '1.5',
            software: 'fabric',
            version: '1.20.1',
          },
        }}
      />,
    );
    await pick(
      zipOf(
        [
          'Tekkit Server/libraries/net/minecraftforge/forge/1.20.1-47.2.0/forge.jar',
          'Tekkit Server/mods/a.jar',
          'Tekkit Server/mods/b.jar',
        ],
        'tekkit-server.zip',
      ),
    );
    expect(await screen.findByText('tekkit-server.zip', undefined, T)).toBeInTheDocument();
    expect(screen.getByText(/2 mods/)).toBeInTheDocument();
    await waitFor(
      () => expect(screen.getByRole('combobox', { name: 'Minecraft version' })).toHaveTextContent('1.20.1'),
      T,
    );
    expect(screen.getByRole('combobox', { name: 'Loader' })).toHaveTextContent('Forge');
    const s = state();
    expect(s.pack).toBeNull();
    expect(s.upload).toMatchObject({ software: 'forge', version: '1.20.1' });
  });

  it('a version MCJars lacks is cleared and named, so the owner picks one', async () => {
    msw.use(http.get('https://mcjars.app/api/v2/builds/FORGE', () => versions(['1.20.1'])));
    render(<Harness start={{ start: 'modpack' }} />);
    await pick(zipOf(['forge-1.7.10-10.13.4.1614-universal.jar', 'mods/a.jar'], 'old.zip'));
    expect(
      await screen.findByText(/names Minecraft 1\.7\.10, which MCJars doesn’t have/, undefined, T),
    ).toBeInTheDocument();
    expect(state().upload).toMatchObject({ software: 'forge', version: '' });
  });

  it('a CurseForge export is refused: it holds no mods', async () => {
    render(<Harness start={{ start: 'modpack' }} />);
    await pick(zipOf(['manifest.json', 'overrides/config/a.toml'], 'export.zip'));
    expect(await screen.findByText(/This is a CurseForge pack export/, undefined, T)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Loader' })).toBeNull();
  });

  it('a Technic client pack is allowed with a warning; a file that is not a zip is refused', async () => {
    render(<Harness start={{ start: 'modpack' }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Upload zip' }));
    await pick(new File(['hello'], 'notes.txt'));
    expect(await screen.findByRole('alert', undefined, T)).toHaveTextContent('Pick a .zip file.');
    await pick(zipOf(['bin/modpack.jar', 'mods/a.jar'], 'technic.zip'));
    expect(await screen.findByText(/This is a Technic client pack/, undefined, T)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Loader' })).toBeInTheDocument();
  });
});

describe('Ruler upload popover', () => {
  it('opens from the start row, chooses a zip from the Software tab and shows what it read, then Undo', async () => {
    msw.use(
      http.get('https://mcjars.app/api/v2/builds/FABRIC', () =>
        HttpResponse.json({
          success: true,
          builds: { '1.20.4': { type: 'RELEASE', java: 17, created: '2024-01-01', latest: { id: 1 } } },
        }),
      ),
    );
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Upload zip' }));
    const pop = await screen.findByRole('dialog', { name: 'Upload a modpack zip' }, T);
    expect(pop).toHaveTextContent('file names only');
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    const names = [
      'fabric-server-launch.jar',
      'libraries/net/fabricmc/intermediary/1.20.4/i.jar',
      'mods/a.jar',
    ];
    const enc = new TextEncoder();
    // the smallest zip the reader accepts: central headers and the end record (no local data is read)
    const cen = names.map((n) => {
      const name = enc.encode(n);
      const c = new Uint8Array(46 + name.length);
      new DataView(c.buffer).setUint32(0, 0x02014b50, true);
      new DataView(c.buffer).setUint16(28, name.length, true);
      c.set(name, 46);
      return c;
    });
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, names.length, true);
    ev.setUint16(10, names.length, true);
    ev.setUint32(
      12,
      cen.reduce((a, c) => a + c.length, 0),
      true,
    );
    await choose(input, new File([...cen, end] as BlobPart[], 'skyblock.zip'));
    expect(await within(pop).findByRole('status', undefined, T)).toHaveTextContent('Fabric 1.20.4 · 1 mod');
    expect(state()).toMatchObject({ start: 'modpack', upload: { software: 'fabric', version: '1.20.4' } });
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(state().upload).toBeNull(), T);
  });
});

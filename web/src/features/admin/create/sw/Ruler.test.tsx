import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { server as msw } from '@/test/msw';
import { defaultSw, emptyLists, type Sw, SwCtx, type SwLists } from '../model';
import { findVersion, Ruler, TimeRuler } from './Ruler';

const T = { timeout: 3000 };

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

  it('switching the provider searches that provider', async () => {
    const seen: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/:provider/search', ({ params, request }) => {
        seen.push(`${params.provider}:${new URL(request.url).searchParams.get('category')}`);
        return page([hit(`${params.provider}-1`, `${params.provider} pack`)]);
      }),
    );
    render(<Harness start={{ start: 'modpack' }} />);
    expect(await screen.findByRole('button', { name: /modrinth pack/ }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'FTB' }));
    expect(await screen.findByRole('button', { name: /ftb pack/ }, T)).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Search FTB modpacks')).toBeInTheDocument();
    screen.getByRole('radio', { name: 'FTB' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'ATLauncher' })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('button', { name: /atlauncher pack/ }, T)).toBeInTheDocument();
    expect(seen).toEqual(['modrinth:modpack', 'ftb:modpack', 'atlauncher:modpack']);
  });

  it('Technic is a link to its site and makes no request', async () => {
    const urls: string[] = [];
    const on = ({ request }: { request: Request }) => urls.push(request.url);
    msw.events.on('request:start', on);
    msw.use(http.get('*/api/client/h0rizon/market/modrinth/search', () => page([])));
    try {
      render(<Harness start={{ start: 'modpack' }} />);
      await screen.findByText('No Modrinth modpacks found.', undefined, T);
      urls.length = 0;
      await userEvent.click(screen.getByRole('radio', { name: 'Technic' }));
      const a = screen.getByRole('link', { name: /Browse Technic modpacks/ });
      expect(a).toHaveAttribute('href', 'https://www.technicpack.net/modpacks');
      expect(a).toHaveAttribute('target', '_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
      expect(screen.getByText(/Technic blocks requests from this server/)).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Search modpacks' })).toBeNull();
      await new Promise((r) => setTimeout(r, 400));
      expect(urls).toEqual([]);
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
    expect(screen.getByRole('radio', { name: 'FTB' })).toHaveAttribute('aria-checked', 'true');
    await screen.findByText('No FTB modpacks found.', undefined, T);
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
    await userEvent.click(screen.getByRole('radio', { name: 'FTB' }));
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

  it('CurseForge without a key shows the API’s message', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () => page([])),
      http.get('*/api/client/h0rizon/market/curseforge/search', () =>
        HttpResponse.json({ errors: ['CurseForge is not set up on this panel'] }, { status: 409 }),
      ),
    );
    render(<Harness start={{ start: 'modpack' }} />);
    await userEvent.click(screen.getByRole('radio', { name: 'CurseForge' }));
    expect(
      await screen.findByText('CurseForge is not set up on this panel', undefined, T),
    ).toBeInTheDocument();
  });
});

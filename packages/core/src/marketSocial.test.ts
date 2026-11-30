import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addToCollection,
  collectionsFor,
  getItemSocial,
  getSocial,
  getTogether,
  listWatches,
  removeFromCollection,
  SOCIAL_BATCH,
  SocialError,
  socialItems,
  unwatch,
  vote,
  watch,
} from './marketSocial';

const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s });
afterEach(() => vi.unstubAllGlobals());

/** Stubs fetch with one reply and records each request's method, path and JSON body. */
function stub(reply: (url: URL) => Response) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const url = new URL(r.url);
      const text = await r.text();
      calls.push({
        method: r.method,
        path: url.pathname + url.search,
        body: text ? JSON.parse(text) : undefined,
      });
      return reply(url);
    }),
  );
  return calls;
}

const S = (provider: string, project_id: string, over: object = {}) => ({
  provider,
  project_id,
  score: 0,
  up: 0,
  down: 0,
  my_vote: null,
  watchers: 0,
  watching: false,
  ...over,
});

describe('marketplace social client', () => {
  it('builds the items list without duplicates', () => {
    expect(
      socialItems([
        { provider: 'modrinth', project_id: 'AANobbMI' },
        { provider: 'spigot', project_id: '28140' },
        { provider: 'modrinth', project_id: 'AANobbMI' },
      ]),
    ).toBe('modrinth:AANobbMI,spigot:28140');
  });

  it('reads votes for cards in batches, and is null without the routes', async () => {
    const calls = stub((u) => {
      const items = (u.searchParams.get('items') ?? '').split(',');
      return json(200, {
        items: items.map((x) => S(x.split(':')[0] ?? '', x.split(':')[1] ?? '', { score: 1 })),
      });
    });
    expect(await getSocial([])).toEqual([]);
    expect(calls).toHaveLength(0);
    const keys = Array.from({ length: SOCIAL_BATCH + 1 }, (_, i) => ({
      provider: 'spigot' as const,
      project_id: String(i),
    }));
    const r = await getSocial(keys);
    expect(r).toHaveLength(SOCIAL_BATCH + 1);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.path).toBe(
      `/api/client/h0rizon/market/social?items=${encodeURIComponent(
        keys
          .slice(0, 100)
          .map((k) => `spigot:${k.project_id}`)
          .join(','),
      )}`,
    );
    stub(() => json(404, {}));
    expect(await getSocial([{ provider: 'hangar', project_id: 'ViaVersion' }])).toBeNull();
    expect(await getItemSocial('hangar', 'ViaVersion')).toBeNull();
  });

  it('votes up, down and takes the vote back', async () => {
    const calls = stub(() => json(200, { social: S('modrinth', 'abc', { score: 1, up: 1, my_vote: 1 }) }));
    expect((await vote('modrinth', 'abc', 1)).my_vote).toBe(1);
    await vote('modrinth', 'abc', -1);
    await vote('modrinth', 'abc', null);
    expect(calls.map((c) => [c.method, c.path, c.body])).toEqual([
      ['PUT', '/api/client/h0rizon/market/modrinth/projects/abc/vote', { value: 1 }],
      ['PUT', '/api/client/h0rizon/market/modrinth/projects/abc/vote', { value: -1 }],
      ['DELETE', '/api/client/h0rizon/market/modrinth/projects/abc/vote', undefined],
    ]);
  });

  it('throws the extension message on errors, and on a 404 write', async () => {
    stub(() => json(429, { errors: ['too many requests'] }));
    await expect(vote('modrinth', 'abc', 1)).rejects.toThrow('too many requests');
    stub(() => json(404, {}));
    await expect(vote('modrinth', 'abc', 1)).rejects.toBeInstanceOf(SocialError);
  });

  it('watches, unwatches and lists watches', async () => {
    const calls = stub((u) =>
      u.pathname.endsWith('/watches')
        ? json(200, { watches: [{ provider: 'modrinth', project_id: 'abc', category: 'mod' }] })
        : json(200, { social: S('modrinth', 'abc', { watching: true, watchers: 1 }) }),
    );
    expect((await watch('modrinth', 'abc', { category: 'mod', title: 'Sodium' })).watching).toBe(true);
    await unwatch('modrinth', 'abc');
    expect(await listWatches()).toHaveLength(1);
    expect(calls.map((c) => [c.method, c.path, c.body])).toEqual([
      ['PUT', '/api/client/h0rizon/market/modrinth/projects/abc/watch', { category: 'mod', title: 'Sodium' }],
      ['DELETE', '/api/client/h0rizon/market/modrinth/projects/abc/watch', undefined],
      ['GET', '/api/client/h0rizon/market/watches', undefined],
    ]);
  });

  it('reads installed together and rejects a malformed body', async () => {
    stub(() =>
      json(200, {
        servers: 3,
        min_servers: 2,
        scope: 'mine',
        items: [{ provider: 'hangar', project_id: 'x', servers: 2 }],
      }),
    );
    const t = await getTogether('hangar', 'ViaVersion');
    expect(t?.items).toHaveLength(1);
    expect(t?.scope).toBe('mine');
    stub(() => json(200, { servers: 3 }));
    await expect(getTogether('hangar', 'ViaVersion')).rejects.toThrow('failed (200)');
  });

  it('adds and removes one collection item', async () => {
    const calls = stub((u) =>
      u.pathname.endsWith('/collections')
        ? json(200, {
            collections: [{ id: 'c1', name: 'Mine', public: false, items_count: 1, contains: true }],
          })
        : json(200, { collection: { id: 'c1', name: 'Mine', items: [] } }),
    );
    expect((await collectionsFor('local', 'survival-plus'))?.[0]?.contains).toBe(true);
    await addToCollection('c1', {
      provider: 'spigot',
      project_id: '28140',
      category: 'plugin',
      title: 'LuckPerms',
    });
    expect((await removeFromCollection('c1', 'spigot', '28140')).id).toBe('c1');
    expect(calls.map((c) => [c.method, c.path])).toEqual([
      ['GET', '/api/client/h0rizon/market/local/projects/survival-plus/collections'],
      ['POST', '/api/client/h0rizon/market/collections/c1/items'],
      ['DELETE', '/api/client/h0rizon/market/collections/c1/items/spigot/28140'],
    ]);
    expect(calls[1]?.body).toEqual({
      provider: 'spigot',
      project_id: '28140',
      category: 'plugin',
      title: 'LuckPerms',
    });
  });
});

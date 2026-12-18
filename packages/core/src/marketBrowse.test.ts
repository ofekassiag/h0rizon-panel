import { describe, expect, it, vi } from 'vitest';
import { type BrowseSearch, listingKey, loadBrowseWindow, matchesBrowseGenre } from './marketBrowse';
import type { Listing } from './marketCatalog';

const item = (
  provider: Listing['provider'],
  id: string,
  downloads: number,
  extra: Partial<Listing> = {},
): Listing => ({
  provider,
  project_id: id,
  slug: id,
  category: 'plugin',
  title: `${provider}-${id}`,
  author: 'Author',
  description: '',
  downloads,
  ...extra,
});

const stream = (provider: string, list: Listing[]): BrowseSearch => ({
  provider,
  fetch: vi.fn(async (page) => ({
    hits: list.slice(page * 20, (page + 1) * 20),
    hasMore: (page + 1) * 20 < list.length,
  })),
});

describe('marketplace browse window', () => {
  it('merges 80 independent provider results into four disjoint, globally sorted pages', async () => {
    const m = stream(
      'modrinth',
      Array.from({ length: 40 }, (_, n) => item('modrinth', `${n}`, 100 - n * 2)),
    );
    const h = stream(
      'hangar',
      Array.from({ length: 40 }, (_, n) => item('hangar', `${n}`, 101 - n * 2)),
    );
    const result = await loadBrowseWindow([m, h], 2, 'downloads');
    expect(result.hasMore).toBe(false);
    expect(result.failed).toEqual([]);
    expect(result.hits).toHaveLength(80);
    expect(result.hits.map((h) => h.downloads)).toEqual(Array.from({ length: 80 }, (_, n) => 101 - n));
    const pages = Array.from({ length: 4 }, (_, n) => result.hits.slice(n * 20, (n + 1) * 20));
    expect(pages.map((p) => p.length)).toEqual([20, 20, 20, 20]);
    expect(new Set(pages.flat().map(listingKey)).size).toBe(80);
    expect(m.fetch).toHaveBeenCalledWith(1);
    expect(h.fetch).toHaveBeenCalledWith(1);
  });

  it('fuses duplicates across different provider pages before filtering and pagination', async () => {
    const m = stream('modrinth', [item('modrinth', 'a', 50, { title: 'LuckPerms' })]);
    const h = stream('hangar', [
      ...Array.from({ length: 20 }, (_, n) => item('hangar', `h${n}`, 70)),
      item('hangar', 'lp', 40, { title: 'LuckPerms' }),
    ]);
    const result = await loadBrowseWindow([m, h], 2, 'downloads');
    expect(result.hits).toHaveLength(21);
    expect(result.hits[0]).toMatchObject({ title: 'LuckPerms', downloads: 90, provider: 'modrinth' });
    expect(result.hits[0]?.sources).toHaveLength(2);
    expect(result.hits.filter((h) => h.downloads >= 80)).toHaveLength(1);
  });

  it('returns healthy providers and distinguishes partial failures from total failure', async () => {
    const failed = {
      provider: 'modrinth',
      fetch: vi.fn(async () => {
        throw new Error('503');
      }),
    };
    const healthy = stream('hangar', [item('hangar', 'same-id', 10)]);
    const result = await loadBrowseWindow([failed, healthy], 2, 'downloads');
    expect(result.failed).toEqual(['modrinth']);
    expect(result.succeeded).toBe(true);
    expect(result.hits).toHaveLength(1);
    expect(await loadBrowseWindow([failed], 2, 'downloads')).toMatchObject({
      failed: ['modrinth'],
      succeeded: false,
      hits: [],
    });
  });

  it('keeps successfully fetched earlier pages when a later provider page fails', async () => {
    const search = {
      provider: 'modrinth',
      fetch: vi.fn(async (page: number) => {
        if (page) throw new Error('503');
        return { hits: [item('modrinth', 'first', 20)], hasMore: true };
      }),
    };
    expect(await loadBrowseWindow([search], 2, 'downloads')).toMatchObject({
      succeeded: true,
      failed: ['modrinth'],
      hasMore: true,
    });
  });

  it('deduplicates a repeated provider identity while retaining same IDs across providers and categories', async () => {
    const first = item('modrinth', 'same-id', 20);
    const result = await loadBrowseWindow(
      [
        stream('modrinth', [first, first, { ...first, category: 'mod' }]),
        stream('hangar', [item('hangar', 'same-id', 10)]),
      ],
      2,
      'relevance',
    );
    expect(result.hits).toHaveLength(3);
    expect(new Set(result.hits.map(listingKey)).size).toBe(3);
  });
  it('recognizes excluded provider-specific genre tags even on a secondary fused listing', async () => {
    const m = stream('modrinth', [
      item('modrinth', 'a', 20, { title: 'Example plugin', categories: ['paper', 'utility'] }),
    ]);
    const h = stream('hangar', [
      item('hangar', 'a', 10, { title: 'Example plugin', categories: ['paper', 'world_management'] }),
    ]);
    const result = await loadBrowseWindow([m, h], 2, 'downloads');
    expect(result.hits).toHaveLength(1);
    const match = result.hits[0];
    if (!match) throw new Error('Expected a fused listing');
    expect(matchesBrowseGenre(match, 'world')).toBe(true);
    expect(matchesBrowseGenre(match, 'admin')).toBe(false);
  });
});

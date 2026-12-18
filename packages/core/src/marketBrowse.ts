import type { Listing, SortId } from './marketCatalog';
import { type Fused, fuse } from './marketFuse';

/** A provider search has its own offset, ordering and result count. */
export interface BrowseSearchPage {
  hits: Listing[];
  hasMore: boolean;
  authors?: Record<string, number | null>;
}

export interface BrowseSearch {
  provider: string;
  fetch: (page: number) => Promise<BrowseSearchPage>;
}

/** Stable identity, including the kind (one project can be offered as both plugin and mod). */
export const listingKey = (l: Listing) => `${l.provider ?? 'modrinth'}:${l.project_id}:${l.category ?? ''}`;

/** Plugin genre IDs map to provider-specific tags in the extension's category registry. Other
 * catalog kinds use their Modrinth tag as the ID. */
const PLUGIN_GENRE_TAGS: Record<string, Record<string, string>> = {
  modrinth: {
    admin: 'management',
    chat: 'social',
    world: 'worldgen',
    games: 'minigame',
    gameplay: 'game-mechanics',
    devtools: 'library',
  },
  hangar: {
    admin: 'admin_tools',
    world: 'world_management',
    roleplay: 'role_playing',
    devtools: 'dev_tools',
  },
};

export function matchesBrowseGenre(l: Fused, id: string): boolean {
  return l.sources.some((source) => {
    const tag = l.category === 'plugin' ? (PLUGIN_GENRE_TAGS[source.provider]?.[id] ?? id) : id;
    return source.categories?.some((category) => category === tag || category === id);
  });
}

/** The fetched window is fused before sorting and pagination. Provider relevance scores are incomparable;
 * for relevance, interleave provider-ranked results by their position instead. */
export function sortBrowse(hits: Fused[], sort: SortId): Fused[] {
  if (sort === 'relevance') return hits;
  const score = (l: Listing) => {
    switch (sort) {
      case 'downloads':
        return l.downloads || 0;
      case 'follows':
        return l.follows ?? 0;
      case 'updated':
        return Date.parse(l.date_modified ?? '') || 0;
      case 'newest':
        return Date.parse(l.date_created ?? '') || 0;
    }
  };
  return [...hits].sort((a, b) => score(b) - score(a) || listingKey(a).localeCompare(listingKey(b)));
}

/** Fetch each stream independently. A failed stream may still have successfully fetched earlier pages. */
export async function loadBrowseWindow(
  searches: BrowseSearch[],
  pages: number,
  sort: SortId,
  signal?: AbortSignal,
) {
  const results = await Promise.all(
    searches.map(async ({ provider, fetch }) => {
      const hits: Listing[] = [];
      const authors: Record<string, number | null> = {};
      let hasMore = false;
      let succeeded = false;
      let error: unknown;
      for (let n = 0; n < pages; n++) {
        signal?.throwIfAborted();
        try {
          const result = await fetch(n);
          succeeded = true;
          hits.push(...result.hits);
          Object.assign(authors, result.authors);
          hasMore = result.hasMore;
          if (!hasMore) break;
        } catch (e) {
          signal?.throwIfAborted();
          error = e;
          break;
        }
      }
      return { provider, hits, authors, hasMore, succeeded, error };
    }),
  );
  // Include every provider at rank 1 before rank 2, etc. Fusion itself picks the preferred primary source.
  const ranked: Listing[] = [];
  const max = Math.max(0, ...results.map((r) => r.hits.length));
  for (let i = 0; i < max; i++) {
    for (const result of results) {
      const hit = result.hits[i];
      if (hit) ranked.push(hit);
    }
  }
  const unique = [...new Map(ranked.map((hit) => [listingKey(hit), hit])).values()];
  return {
    hits: sortBrowse(fuse([unique]), sort),
    authors: Object.assign({}, ...results.map((r) => r.authors)) as Record<string, number | null>,
    hasMore: results.some((r) => r.hasMore),
    failed: [...new Set(results.filter((r) => r.error !== undefined).map((r) => r.provider))],
    succeeded: results.some((r) => r.succeeded),
    attempted: results.length > 0,
  };
}

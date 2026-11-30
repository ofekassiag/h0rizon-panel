import type { CategoryId, SourceId } from './marketCatalog';
import type { Collection } from './marketPresets';

/**
 * Marketplace social data (Marketplace prototype, D-046; extension `market::social`, migration
 * `20261202000000_h0_market_social`): votes, watches, "installed together" and one-at-a-time collection items for
 * any add-on. An add-on is a provider (`SourceId`, or `local` for a preset slug) and its project id.
 * Getters return `null` on 404 (an extension without these routes), so a page can leave the feature out.
 */
const C = '/api/client/h0rizon/market';

export type SocialProvider = SourceId | 'local';
export interface AddonKey {
  provider: SocialProvider;
  project_id: string;
}

export interface Social extends AddonKey {
  /** Up votes minus down votes. */
  score: number;
  up: number;
  down: number;
  my_vote: 1 | -1 | null;
  watchers: number;
  watching: boolean;
}

export interface Watched extends AddonKey {
  category: CategoryId;
  title: string | null;
  icon_url: string | null;
  created: string;
  /** Newest version the panel saw (null before the first check, and always for spigot and local). */
  latest_version_id: string | null;
  latest_version_number: string | null;
  checked: string | null;
}

export interface TogetherItem extends AddonKey {
  category: CategoryId;
  title: string | null;
  icon_url: string | null;
  /** Install targets (server + instance) in scope that have both. */
  servers: number;
}
export interface Together {
  /** Install targets in scope that have the add-on asked about; 0 when below `min_servers` (then no items). */
  servers: number;
  /** `mine`: only servers you can open (owner or subuser); `panel`: the whole panel (full admins). */
  scope?: 'mine' | 'panel';
  /** Items are listed only when they share at least this many servers. */
  min_servers: number;
  items: TogetherItem[];
}

export interface CollectionChoice {
  id: string;
  name: string;
  public: boolean;
  items_count: number;
  /** Whether this add-on is already in it. */
  contains: boolean;
}

export class SocialError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** At most this many add-ons per `getSocial` call (the extension's limit). */
export const SOCIAL_BATCH = 100;

async function call(path: string, init: RequestInit = {}) {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty */
  }
  return { status: r.status, body };
}
const errText = (b: unknown, f: string) => ((b as { errors?: string[] } | null)?.errors ?? []).join(' ') || f;
async function req<T>(path: string, pick: (b: unknown) => T | undefined, what: string, init?: RequestInit) {
  const { status, body } = await call(path, init);
  if (status === 404) return null;
  const v = status >= 200 && status < 300 ? pick(body) : undefined;
  if (v === undefined) throw new SocialError(errText(body, `${what} failed (${status})`), status);
  return v;
}
/** For writes: a 404 is an error too (the thing or the route is gone). */
async function write<T>(path: string, pick: (b: unknown) => T | undefined, what: string, init: RequestInit) {
  const v = await req(path, pick, what, init);
  if (v === null) throw new SocialError(`${what} failed: not available on this panel`, 404);
  return v;
}
const k =
  <T>(key: string) =>
  (b: unknown) =>
    (b as Record<string, T> | null)?.[key] ?? undefined;
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
const enc = encodeURIComponent;
const item = (provider: string, id: string) => `${C}/${enc(provider)}/projects/${enc(id)}`;

/** The `items=` value: `provider:id` pairs, duplicates dropped. */
export function socialItems(keys: readonly AddonKey[]): string {
  return [...new Set(keys.map((x) => `${x.provider}:${x.project_id}`))].join(',');
}

/** Votes and watches for a page of cards, in the order asked. Over `SOCIAL_BATCH` keys are read in several calls. */
export async function getSocial(keys: readonly AddonKey[]): Promise<Social[] | null> {
  const uniq = [...new Map(keys.map((x) => [`${x.provider}:${x.project_id}`, x])).values()];
  if (!uniq.length) return [];
  const out: Social[] = [];
  for (let i = 0; i < uniq.length; i += SOCIAL_BATCH) {
    const part = await req(
      `${C}/social?items=${enc(socialItems(uniq.slice(i, i + SOCIAL_BATCH)))}`,
      k<Social[]>('items'),
      'Loading votes',
    );
    if (part === null) return null;
    out.push(...part);
  }
  return out;
}

export const getItemSocial = (provider: SocialProvider, id: string) =>
  req(`${item(provider, id)}/social`, k<Social>('social'), 'Loading votes');

/** Up (1), down (-1), or take your vote back (null). */
export const vote = (provider: SocialProvider, id: string, value: 1 | -1 | null) =>
  write(
    `${item(provider, id)}/vote`,
    k<Social>('social'),
    'Saving your vote',
    value === null ? json('DELETE') : json('PUT', { value }),
  );

export const watch = (
  provider: SocialProvider,
  id: string,
  b: { category: CategoryId; title?: string | null; icon_url?: string | null },
) => write(`${item(provider, id)}/watch`, k<Social>('social'), 'Watching', json('PUT', b));
export const unwatch = (provider: SocialProvider, id: string) =>
  write(`${item(provider, id)}/watch`, k<Social>('social'), 'Unwatching', json('DELETE'));
export const listWatches = () => req(`${C}/watches`, k<Watched[]>('watches'), 'Loading watched add-ons');

export const getTogether = (provider: SocialProvider, id: string) =>
  req(
    `${item(provider, id)}/together`,
    (b) => (b && Array.isArray((b as Together).items) ? (b as Together) : undefined),
    'Loading add-ons installed together',
  );

/** Your collections, each saying whether it already holds this add-on ("Save to collection"). */
export const collectionsFor = (provider: SocialProvider, id: string) =>
  req(`${item(provider, id)}/collections`, k<CollectionChoice[]>('collections'), 'Loading your collections');
export const addToCollection = (
  collection: string,
  b: AddonKey & {
    category: CategoryId;
    note?: string | null;
    title?: string | null;
    icon_url?: string | null;
  },
) =>
  write(
    `${C}/collections/${enc(collection)}/items`,
    k<Collection>('collection'),
    'Adding to the collection',
    json('POST', b),
  );
export const removeFromCollection = (collection: string, provider: SocialProvider, id: string) =>
  write(
    `${C}/collections/${enc(collection)}/items/${enc(provider)}/${enc(id)}`,
    k<Collection>('collection'),
    'Removing from the collection',
    json('DELETE'),
  );

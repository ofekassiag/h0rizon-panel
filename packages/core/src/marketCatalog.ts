import type { ProviderId } from './market';
import type { Hit, Version } from './modrinth';

/**
 * Marketplace catalog (MARKETPLACE_PLAN.md §5, extension v0.6): categories, home rails, item details, creator
 * profiles and security flags, all served by the H0rizon extension under `/api/client/h0rizon/market/`.
 * Every getter returns `null` when the extension is older than v0.6 (404), so pages can fall back to the v0.5
 * Add-ons browser. Provider text (descriptions, changelogs) is untrusted: render it with `SafeMarkdown` only.
 */
const BASE = '/api/client/h0rizon/market';

export type CategoryId = 'plugin' | 'mod' | 'datapack' | 'resourcepack' | 'world' | 'modpack' | 'preset';
export type SortId = 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated';

export interface Category {
  id: CategoryId;
  label: string;
  description: string;
  providers: ProviderId[];
  install: 'supported' | 'planned';
}

/** A search hit with the v0.6 additions (all optional so v0.5 results still type-check). */
/** Where a listing comes from: an extension provider, or SpigotMC read in the browser (spiget.ts). */
export type SourceId = ProviderId | 'spigot';

export interface Listing extends Hit {
  provider?: SourceId;
  category?: CategoryId;
  follows?: number | null;
  date_modified?: string | null;
  date_created?: string | null;
  server_side?: string | null;
  gallery_thumb?: string | null;
  license?: string | null;
  /** SpigotMC only: hosted elsewhere or paid, so the panel can't download it (the item page links out) */
  external?: boolean;
}

export interface GalleryImage {
  url: string;
  title?: string | null;
  description?: string | null;
  featured?: boolean;
}

export interface Author {
  id: string;
  name: string;
  url?: string | null;
  avatar_url?: string | null;
  role?: string | null;
}

export interface ListingDetail {
  provider: ProviderId;
  project_id: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  body_format: 'markdown' | 'html' | 'text';
  icon_url?: string | null;
  gallery: GalleryImage[];
  authors: Author[];
  license?: { id?: string | null; name?: string | null; url?: string | null } | null;
  links: {
    page?: string | null;
    source?: string | null;
    issues?: string | null;
    wiki?: string | null;
    discord?: string | null;
  };
  categories: string[];
  game_versions: string[];
  loaders: string[];
  downloads: number;
  followers?: number | null;
  client_side?: string | null;
  server_side?: string | null;
  published?: string | null;
  updated?: string | null;
  category?: CategoryId | null;
}

export interface ListingVersion extends Version {
  changelog?: string | null;
  downloads?: number | null;
}

export interface CreatorProfile {
  author: {
    id: string;
    name: string;
    avatar_url?: string | null;
    bio?: string | null;
    url?: string | null;
    joined?: string | null;
  };
  projects: Listing[];
}

export interface HomeSection {
  id: string;
  title: string;
  items: Listing[];
}

export interface Flag {
  provider: ProviderId;
  project_id: string;
  version_id?: string | null;
  level: 'malicious' | 'vulnerable' | 'deprecated';
  note: string;
}

export class MarketError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}, signal?: AbortSignal) {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      credentials: 'same-origin',
      signal,
      ...init,
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty or not JSON */
  }
  return { status: r.status, body };
}

const errText = (b: unknown, fallback: string) =>
  ((b as { errors?: string[] } | null)?.errors ?? []).join(' ') || fallback;

/** `null` on 404 (older extension), throws on other errors, else `pick(body)`. */
async function get<T>(path: string, pick: (b: unknown) => T | undefined, what: string, signal?: AbortSignal) {
  const { status, body } = await call(path, {}, signal);
  if (status === 404) return null;
  const v = status === 200 ? pick(body) : undefined;
  if (v === undefined) throw new MarketError(errText(body, `Could not load ${what} (${status})`), status);
  return v;
}

const arr = <T>(b: unknown, key: string): T[] | undefined => {
  const v = (b as Record<string, unknown> | null)?.[key];
  return Array.isArray(v) ? (v as T[]) : undefined;
};

export const getCategories = (signal?: AbortSignal) =>
  get(`${BASE}/categories`, (b) => arr<Category>(b, 'categories'), 'categories', signal);

export const getHome = (category: CategoryId, signal?: AbortSignal) =>
  get(`${BASE}/home?category=${category}`, (b) => arr<HomeSection>(b, 'sections'), 'the marketplace', signal);

export interface SearchParams {
  category: CategoryId;
  q?: string;
  loaders?: string[];
  gameVersion?: string;
  sort?: SortId;
  offset?: number;
}

export function searchQuery(p: SearchParams): string {
  const u = new URLSearchParams({ category: p.category });
  if (p.q?.trim()) u.set('q', p.q.trim());
  if (p.loaders?.length) u.set('loaders', p.loaders.join(','));
  if (p.gameVersion?.trim()) u.set('game_version', p.gameVersion.trim());
  if (p.sort && p.sort !== 'relevance') u.set('sort', p.sort);
  if (p.offset) u.set('offset', String(p.offset));
  return u.toString();
}

export const searchCatalog = (provider: ProviderId, p: SearchParams, signal?: AbortSignal) =>
  get(
    `${BASE}/${provider}/search?${searchQuery(p)}`,
    (b) =>
      arr<Listing>(b, 'hits') ? (b as { hits: Listing[]; total_hits: number; offset: number }) : undefined,
    'search results',
    signal,
  );

const enc = encodeURIComponent;

export const getDetail = (provider: ProviderId, id: string, signal?: AbortSignal) =>
  get(
    `${BASE}/${provider}/projects/${enc(id)}`,
    (b) => (b && typeof (b as ListingDetail).title === 'string' ? (b as ListingDetail) : undefined),
    'this project',
    signal,
  );

export const getVersions = (
  provider: ProviderId,
  id: string,
  p: { category: CategoryId; loaders?: string[]; gameVersion?: string },
  signal?: AbortSignal,
) => {
  const u = new URLSearchParams({ category: p.category });
  if (p.loaders?.length) u.set('loaders', p.loaders.join(','));
  if (p.gameVersion?.trim()) u.set('game_version', p.gameVersion.trim());
  return get(
    `${BASE}/${provider}/projects/${enc(id)}/versions?${u}`,
    (b) => arr<ListingVersion>(b, 'versions'),
    'versions',
    signal,
  );
};

export const getCreator = (provider: ProviderId, id: string, signal?: AbortSignal) =>
  get(
    `${BASE}/${provider}/authors/${enc(id)}`,
    (b) => (b && (b as CreatorProfile).author && arr(b, 'projects') ? (b as CreatorProfile) : undefined),
    'this creator',
    signal,
  );

/** A preset card as the extension lists it (presets/service.rs `card`). */
export interface PresetCard {
  id: string;
  slug: string;
  name: string;
  summary: string;
  kind?: string | null;
  software?: string | null;
  version?: string | null;
  downloads: number;
  rating?: { avg: number | null; count: number };
  cover_url?: string | null;
  updated_at: string;
  status?: string;
  visibility?: string;
}
/** An H0rizon publisher (a user of this panel) and their presets. */
export interface Publisher {
  publisher: {
    uuid: string;
    name: string;
    bio: string;
    verified: boolean;
    joined: string;
    suspended?: boolean;
  };
  presets: PresetCard[];
}
/** GET …/market/publishers/{uuid} [Verified: extension routes/community.rs `publisher`]. */
export const getPublisher = (uuid: string, signal?: AbortSignal) =>
  get(
    `${BASE}/publishers/${enc(uuid)}`,
    (b) => ((b as Publisher | null)?.publisher && arr(b, 'presets') ? (b as Publisher) : undefined),
    'this profile',
    signal,
  );
/** PUT …/market/publishers/me {display_name 2–40, bio ≤ 1000} [Verified: community.rs `put_me`, validate.rs]. */
export async function putMyProfile(display_name: string, bio: string) {
  const { status, body } = await call(`${BASE}/publishers/me`, {
    method: 'PUT',
    body: JSON.stringify({ display_name, bio }),
  });
  if (status !== 200) throw new MarketError(errText(body, `Saving failed (${status})`), status);
}

/** Security flags (#17) for installed or shown items; `null` = extension without flags. */
export async function checkFlags(
  items: { provider: ProviderId; project_id: string; version_id?: string | null }[],
): Promise<Flag[] | null> {
  if (!items.length) return [];
  const { status, body } = await call(`${BASE}/flags/check`, {
    method: 'POST',
    body: JSON.stringify({ items: items.slice(0, 200) }),
  });
  if (status === 404) return null;
  const f = arr<Flag>(body, 'flags');
  if (status !== 200 || !f) throw new MarketError(errText(body, `Could not check flags (${status})`), status);
  return f;
}

/** Whether the extension serves presets (v0.8+): the instance page's "From a preset" choice depends on it. */
export async function presetsAvailable(): Promise<boolean> {
  try {
    const { status } = await call(`${BASE}/presets?limit=1`);
    return status === 200;
  } catch {
    return false;
  }
}

/* ---------- admin: featured + flags ---------- */

export interface FeaturedRow {
  id?: string;
  section: string;
  provider: ProviderId;
  project_id: string;
  position: number;
  note?: string | null;
}
export interface FlagRow extends Flag {
  id?: string;
}

const ADMIN = '/api/admin/h0rizon/market';
export const getFeatured = () =>
  get(`${ADMIN}/featured`, (b) => arr<FeaturedRow>(b, 'items'), 'featured items');
export const getFlagRows = () => get(`${ADMIN}/flags`, (b) => arr<FlagRow>(b, 'items'), 'flags');

async function put<T>(path: string, items: T[]) {
  const { status, body } = await call(path, { method: 'PUT', body: JSON.stringify({ items }) });
  if (status !== 200) throw new MarketError(errText(body, `Saving failed (${status})`), status);
}
export const putFeatured = (items: FeaturedRow[]) => put(`${ADMIN}/featured`, items);
export const putFlagRows = (items: FlagRow[]) => put(`${ADMIN}/flags`, items);

/* ---------- display helpers ---------- */

export const CATEGORY_FALLBACK: Category[] = [
  {
    id: 'plugin',
    label: 'Plugins',
    description: 'Server-side plugins for Paper, Purpur, Spigot and proxies.',
    providers: ['modrinth', 'hangar'],
    install: 'supported',
  },
  {
    id: 'mod',
    label: 'Mods',
    description: 'Fabric, Forge, NeoForge and Quilt mods that run on the server.',
    providers: ['modrinth'],
    install: 'supported',
  },
];

export const SORTS: { id: SortId; label: string }[] = [
  { id: 'relevance', label: 'Relevance' },
  { id: 'downloads', label: 'Most downloaded' },
  { id: 'follows', label: 'Most followed' },
  { id: 'newest', label: 'Newest' },
  { id: 'updated', label: 'Recently updated' },
];

export const isCategory = (s: string | undefined): s is CategoryId =>
  !!s && ['plugin', 'mod', 'datapack', 'resourcepack', 'world', 'modpack', 'preset'].includes(s);

export const isProvider = (s: string | undefined): s is ProviderId =>
  s === 'modrinth' || s === 'hangar' || s === 'curseforge';

/** Only https URLs leave this module as links or images. */
export const httpsOnly = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' ? x.toString() : null;
  } catch {
    return null;
  }
};

export function compactNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

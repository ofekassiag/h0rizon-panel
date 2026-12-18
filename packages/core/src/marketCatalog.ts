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
  /** Extension v1.3: the Browse genre facet (absent before v1.3). */
  genres?: Genre[];
}

/** A genre for `genres=` on search; `providers` are the ones that can filter by it. */
export interface Genre {
  id: string;
  label: string;
  providers: ProviderId[];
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
  /** trending only (D-046 phase 2): places moved since `since` (project_id → places, + = up) */
  moves?: { since: string | null; places: Record<string, number> } | null;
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

export interface CatalogRegistry {
  categories: Category[];
  disabledSources: string[];
}

/** All enabled sources for a category, including the browser's SpigotMC catalog. */
export function catalogProviders(category: CategoryId, registry?: CatalogRegistry | null): SourceId[] {
  if (category === 'preset') return [];
  const registered = registry?.categories.find((c) => c.id === category)?.providers;
  const fallback: ProviderId[] =
    category === 'plugin' ? ['modrinth', 'hangar'] : category === 'world' ? [] : ['modrinth'];
  const providers: SourceId[] = (registered ?? fallback).filter(isProvider);
  if (category === 'plugin') providers.push('spigot');
  return [...new Set(providers)].filter((provider) => !registry?.disabledSources.includes(provider));
}

/** One response carries both category metadata and disabled provider IDs. */
export function getCatalogRegistry(signal?: AbortSignal) {
  return get<CatalogRegistry>(
    `${BASE}/categories`,
    (b) => {
      const categories = arr<Category>(b, 'categories');
      if (!categories) return undefined;
      const disabled = arr<unknown>(b, 'disabled_sources') ?? [];
      return { categories, disabledSources: disabled.filter((x): x is string => typeof x === 'string') };
    },
    'categories',
    signal,
  );
}

export const getCategories = (signal?: AbortSignal) =>
  get(`${BASE}/categories`, (b) => arr<Category>(b, 'categories'), 'categories', signal);

/** Source ids currently disabled by an admin (`modrinth`, `hangar`, `curseforge`, `spigot`, `ftb`, `atlauncher`). */
export const getDisabledSources = (signal?: AbortSignal) =>
  get(
    `${BASE}/categories`,
    (b) => {
      const list = (b as { disabled_sources?: unknown } | null)?.disabled_sources;
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    },
    'disabled sources',
    signal,
  );

export const getHome = (category: CategoryId, signal?: AbortSignal) =>
  get(`${BASE}/home?category=${category}`, (b) => arr<HomeSection>(b, 'sections'), 'the marketplace', signal);

export interface SearchParams {
  category: CategoryId;
  q?: string;
  loaders?: string[];
  gameVersion?: string;
  sort?: SortId;
  offset?: number;
  /** genre ids, any of them matches (extension v1.3) */
  genres?: string[];
}

export function searchQuery(p: SearchParams): string {
  const u = new URLSearchParams({ category: p.category });
  if (p.q?.trim()) u.set('q', p.q.trim());
  if (p.loaders?.length) u.set('loaders', p.loaders.join(','));
  if (p.gameVersion?.trim()) u.set('game_version', p.gameVersion.trim());
  if (p.sort && p.sort !== 'relevance') u.set('sort', p.sort);
  if (p.offset) u.set('offset', String(p.offset));
  if (p.genres?.length) u.set('genres', p.genres.join(','));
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

/**
 * Lists a provider may leave out (FTB and ATLauncher have no gallery, followers or download counts) default to empty,
 * so a page can read them without guards.
 */
export function normalizeDetail(b: ListingDetail): ListingDetail {
  const list = <T>(x: T[] | null | undefined) => (Array.isArray(x) ? x : []);
  return {
    ...b,
    description: b.description ?? '',
    body: b.body ?? '',
    gallery: list(b.gallery),
    authors: list(b.authors),
    categories: list(b.categories),
    game_versions: list(b.game_versions),
    loaders: list(b.loaders),
    links: b.links ?? {},
  };
}

/**
 * The project's page on the provider's site when the extension gave none: FTB `modpacks/{id}-{slug}`, ATLauncher
 * `pack/<name without anything but letters and digits>` (plan 2026-11-26, Provider facts). Null for the others.
 */
export function providerPage(provider: ProviderId, id: string, slug: string, title: string): string | null {
  if (provider === 'ftb' && /^\d+$/.test(id))
    return `https://www.feed-the-beast.com/modpacks/${id}${slug ? `-${encodeURIComponent(slug)}` : ''}`;
  if (provider === 'atlauncher') {
    const safe = (title || '').replace(/[^A-Za-z0-9]/g, '');
    return safe ? `https://atlauncher.com/pack/${safe}` : null;
  }
  return null;
}

export const getDetail = (provider: ProviderId, id: string, signal?: AbortSignal) =>
  get(
    `${BASE}/${provider}/projects/${enc(id)}`,
    (b) =>
      b && typeof (b as ListingDetail).title === 'string' ? normalizeDetail(b as ListingDetail) : undefined,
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
  s === 'modrinth' || s === 'hangar' || s === 'curseforge' || s === 'ftb' || s === 'atlauncher';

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

/* ---------- My library and publishing presets (extension routes/library.rs, routes/presets.rs) ---------- */

/** One installed item on one of the person's servers (GET …/market/library [Verified: routes/library.rs]). */
export interface LibraryItem {
  category: string;
  provider: string;
  project_id: string;
  version_id: string;
  version_number: string;
  path: string;
  title?: string | null;
  icon_url?: string | null;
  latest_version_number?: string | null;
  update?: boolean;
  flag?: { level: string; note?: string | null } | null;
  server: string;
  server_name?: string | null;
  instance?: string | null;
}
export const getLibrary = (signal?: AbortSignal) =>
  get(`${BASE}/library`, (b) => arr<LibraryItem>(b, 'items'), 'your library', signal);

/** A marketplace event of the person's (install, update, remove, preset…), newest first. */
export interface LibraryEvent {
  id: number;
  at: string;
  server_uuid?: string | null;
  instance_slug?: string | null;
  action: string;
  subject: { kind?: string; items?: { title?: string; project?: string; id?: string }[] } | null;
  outcome: string;
}
export const getLibraryHistory = (before?: number, signal?: AbortSignal) =>
  get(
    `${BASE}/library/history?limit=50${before ? `&before=${before}` : ''}`,
    (b) => arr<LibraryEvent>(b, 'events'),
    'your history',
    signal,
  );

export const getMyPresets = (signal?: AbortSignal) =>
  get(`${BASE}/presets/mine`, (b) => arr<PresetCard>(b, 'presets'), 'your presets', signal);

/** What `presets/capture` found on a server: the manifest, stripped secrets and files it couldn't match. */
export interface Capture {
  manifest: {
    software?: { id: string; version?: string | null } | null;
    components?: { id: string; title?: string; category?: string; required?: boolean; version?: string }[];
    files?: { path: string }[];
    world?: unknown;
    [k: string]: unknown;
  };
  secrets: { path: string; line?: number; hint?: string }[];
  unmatched: { path: string; size: number }[];
}
/** POST /api/client/servers/{s}/h0rizon/market/presets/capture [Verified: docs/marketplace-api-presets-community.md]. */
export async function capturePreset(
  server: string,
  body: { target: string | null; name: string; include_files: string[]; include_properties: boolean },
) {
  const { status, body: b } = await call(
    `/api/client/servers/${enc(server)}/h0rizon/market/presets/capture`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
  if (status !== 200) throw new MarketError(errText(b, `Couldn’t read the server (${status})`), status);
  return b as Capture;
}

export interface NewPreset {
  name: string;
  summary: string;
  body: string;
  tags: string[];
  kind: string;
  visibility: 'public' | 'unlisted' | 'private';
  version: string;
  changelog: string;
  manifest: unknown;
}
/** POST …/market/presets (a draft), then POST …/presets/{id}/submit for public ones. */
export async function publishPreset(p: NewPreset): Promise<PresetCard & { status?: string }> {
  const { status, body } = await call(`${BASE}/presets`, { method: 'POST', body: JSON.stringify(p) });
  const preset = (body as { preset?: PresetCard } | null)?.preset;
  if ((status !== 200 && status !== 201) || !preset)
    throw new MarketError(errText(body, `Publishing failed (${status})`), status);
  if (p.visibility !== 'public') return preset;
  const s = await call(`${BASE}/presets/${enc(preset.id)}/submit`, { method: 'POST' });
  const sub = (s.body as { preset?: PresetCard } | null)?.preset;
  if (s.status !== 200)
    throw new MarketError(errText(s.body, `Submitting for review failed (${s.status})`), s.status);
  return sub ?? preset;
}

/* ---------------- showcase: badges and the home layout (round 4, extension `market::showcase`) ---------------- */

export type BadgeColor = 'accent' | 'ok' | 'warn' | 'bad' | 'teal' | 'violet' | 'pink' | 'gray';
export const BADGE_COLORS: BadgeColor[] = ['accent', 'ok', 'warn', 'bad', 'teal', 'violet', 'pink', 'gray'];
/** Icons a badge may use (the extension's whitelist; all in the design system's set). */
export const BADGE_ICONS = [
  'star',
  'check',
  'spark',
  'bolt',
  'shield',
  'bulb',
  'eye',
  'lock',
  'plug',
  'box',
  'layers',
  'globe',
  'users',
  'store',
] as const;
export type BadgeIcon = (typeof BADGE_ICONS)[number];
export interface BadgeTag {
  slug: string;
  name: string;
  color: BadgeColor;
  icon: BadgeIcon;
}
/** `on` maps `provider:project_id` (or `preset:<id>`) to the badge slugs it carries. */
export interface BadgeView {
  badges: BadgeTag[];
  on: Record<string, string[]>;
}
export type ShelfKind =
  | 'kinds'
  | 'featured'
  | 'trending'
  | 'top_for'
  | 'jars'
  | 'genres'
  | 'recommended'
  | 'creators'
  | 'popular'
  | 'presets'
  | 'new'
  | 'updated'
  | 'resourcepacks'
  | 'collections'
  | 'custom';
/** A project an admin put on the Discover page, with what's needed to draw it (D-046 phase 2). */
export interface MarketPick {
  provider: ProviderId;
  project_id: string;
  category: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  icon_url?: string | null;
  downloads: number;
  /** the admin's line about it */
  note?: string | null;
}
/** A custom section's rule, run as a catalog search. */
export interface ShelfRule {
  category: CategoryId;
  genres: string[];
  loaders: string[];
  sort: Exclude<SortId, 'relevance'>;
  limit: number;
}
export type ShelfDisplay = 'shelf' | 'grid' | 'list';
export interface ShelfConf {
  kind: ShelfKind;
  /** required for `custom`; `{server}` and `{software}` are filled in */
  title?: string | null;
  hidden?: boolean;
  /** custom only */
  id?: string | null;
  sub?: string | null;
  display?: ShelfDisplay | null;
  source?: 'pick' | 'rule' | null;
  items?: MarketPick[];
  rule?: ShelfRule | null;
}
export interface HeroPick {
  item: MarketPick;
  kicker?: string | null;
  why?: string | null;
}
export type TrendMode = 'auto' | 'manual' | 'mix';
export interface TrendConf {
  mode: TrendMode;
  window: 'week' | 'month';
  pins: MarketPick[];
  manual: MarketPick[];
}
export interface HomeLayout {
  shelves: ShelfConf[];
  hero: { off: boolean; picks?: HeroPick[] };
  trending?: TrendConf;
}
export const DEFAULT_TREND: TrendConf = { mode: 'auto', window: 'week', pins: [], manual: [] };
/** A shelf's key on the page: a custom section's id, else its kind. */
export const shelfKey = (s: Pick<ShelfConf, 'kind' | 'id'>) =>
  s.kind === 'custom' ? `custom:${s.id}` : s.kind;
/** A listing as a Pick (what the page stores for a hand-picked project). */
export function toPick(l: Listing, category: string, note?: string | null): MarketPick {
  return {
    provider: (l.provider ?? 'modrinth') as ProviderId,
    project_id: l.project_id,
    category,
    slug: l.slug ?? '',
    title: l.title,
    author: l.author ?? '',
    description: (l.description ?? '').slice(0, 300),
    icon_url: httpsOnly(l.icon_url),
    downloads: l.downloads ?? 0,
    note: note ?? null,
  };
}
/** A Pick drawn as a listing. */
export const pickListing = (p: MarketPick): Listing => ({
  project_id: p.project_id,
  slug: p.slug || p.project_id,
  title: p.title,
  description: p.description,
  author: p.author,
  downloads: p.downloads,
  icon_url: p.icon_url ?? null,
  provider: p.provider,
  category: (p.category || undefined) as CategoryId | undefined,
});
/** Fills `{server}` and `{software}` in a section title. */
export const fillTitle = (t: string, server?: string | null, software?: string | null) =>
  t.replace(/\{server\}/g, server || 'your server').replace(/\{software\}/g, software || 'your software');
export const SHELF_KINDS: { kind: ShelfKind; title: string; sub: string }[] = [
  { kind: 'kinds', title: 'Category tiles', sub: 'Quick-jump cards for plugins, mods, worlds and more' },
  { kind: 'featured', title: 'Featured', sub: 'Your hand-picked projects' },
  { kind: 'trending', title: 'Trending', sub: 'Most followed lately' },
  { kind: 'top_for', title: 'Top for your server', sub: 'Most downloaded for the active server software' },
  { kind: 'jars', title: 'Find by server software', sub: 'Interactive jar strip (Paper, Fabric, Forge…)' },
  { kind: 'genres', title: 'Popular categories', sub: 'Genre filter chips for quick browsing' },
  {
    kind: 'recommended',
    title: 'Recommended for you',
    sub: 'Tailored picks from server health & co-installs',
  },
  { kind: 'creators', title: 'Creators', sub: 'Popular authors across the catalog' },
  { kind: 'popular', title: 'Popular', sub: 'Most downloaded' },
  { kind: 'presets', title: 'Server presets', sub: 'Whole servers in one install' },
  { kind: 'new', title: 'New', sub: 'Fresh releases' },
  { kind: 'updated', title: 'Recently updated', sub: 'Just got a new version' },
  { kind: 'resourcepacks', title: 'Resource packs', sub: 'Visual packs & server textures' },
  { kind: 'collections', title: 'Community collections', sub: 'Curated add-on sets shared by players' },
  { kind: 'custom', title: 'Custom section', sub: 'Projects you pick, or a rule' },
];
/** The home as it was before layouts existed. */
export const DEFAULT_LAYOUT: HomeLayout = {
  shelves: SHELF_KINDS.filter((s) => s.kind !== 'custom').map((s) => ({ kind: s.kind })),
  hero: { off: false },
  trending: DEFAULT_TREND,
};

/** Badges for every card; null when the extension is older than round 4. */
export const getBadges = (signal?: AbortSignal) =>
  get(
    `${BASE}/badges`,
    (b) => {
      const v = b as BadgeView | null;
      return v && Array.isArray(v.badges) && v.on && typeof v.on === 'object' ? v : undefined;
    },
    'badges',
    signal,
  );

/** The admin's home layout; null when the extension is older than round 4. */
export const getLayout = (signal?: AbortSignal) =>
  get(
    `${BASE}/layout`,
    (b) => {
      const l = (b as { layout?: HomeLayout } | null)?.layout;
      return l && Array.isArray(l.shelves) ? l : undefined;
    },
    'the marketplace layout',
    signal,
  );

/** The badges an item wears, in the admin's order. */
export function badgesFor(view: BadgeView | null | undefined, key: string): BadgeTag[] {
  const slugs = view?.on[key];
  if (!view || !slugs?.length) return [];
  return view.badges.filter((b) => slugs.includes(b.slug));
}

/** A custom section in the arranged home (D-046 phase 2). */
export interface CustomSlot {
  id: string;
  title: string;
  custom: ShelfConf;
}

/**
 * Orders the home's sections by the layout: hidden shelves go, titles are replaced, the `presets` slot says where the
 * presets shelf sits, and custom sections take their place. Sections the layout doesn't name (a newer extension's)
 * keep their place at the end, except `trending-month`, which only feeds Trending.
 */
export function arrangeHome<S extends { id: string; title: string }>(
  sections: S[],
  layout: HomeLayout | null | undefined,
): (S | { id: 'presets'; title: string } | CustomSlot)[] {
  const l = layout ?? DEFAULT_LAYOUT;
  const out: (S | { id: 'presets'; title: string } | CustomSlot)[] = [];
  const named = new Set(l.shelves.map((s) => s.kind as string));
  for (const c of l.shelves) {
    if (c.hidden) continue;
    const t = c.title?.trim();
    if (c.kind === 'presets') {
      out.push({ id: 'presets', title: t || 'Server presets' });
      continue;
    }
    if (c.kind === 'custom') {
      if (c.id && t) out.push({ id: `custom:${c.id}`, title: t, custom: c });
      continue;
    }
    const s = sections.find((x) => x.id === c.kind);
    if (s) out.push(t ? { ...s, title: t } : s);
  }
  for (const s of sections) if (!named.has(s.id) && !s.id.startsWith('trending-')) out.push(s);
  return out;
}

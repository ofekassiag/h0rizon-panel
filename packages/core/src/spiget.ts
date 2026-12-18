/**
 * SpigotMC plugins through Spiget (https://spiget.org, owner request 2026-11-17), read from the browser:
 * `https://api.spiget.org` is in the panel CSP connect-src (owner approval 2026-11-17) and answers with
 * `access-control-allow-origin: *`. Downloads never go through the browser: Wings fetches
 * `api.spiget.org/v2/resources/{id}/download` (it redirects to cdn.spiget.org) with core `files/pull`.
 * External resources (hosted elsewhere) and premium ones can't be downloaded: they open on SpigotMC instead.
 * [Verified: live API 2026-11-17: /v2/search/resources/{q}, /v2/resources, /v2/resources/{id}, /v2/authors/{id};
 * X-Page-Count header; icon.data is base64.]
 */
import type { Listing } from './marketCatalog';

export const SPIGET = 'https://api.spiget.org/v2';
/** Spiget category 3 is "Bungee - Proxy": proxy plugins, not server plugins. */
const PROXY_CATEGORY = 3;
const FIELDS =
  'id,name,tag,downloads,rating,icon,author,testedVersions,updateDate,releaseDate,external,premium,file,likes,category';

export interface SpigotResource {
  id: number;
  name: string;
  tag: string;
  downloads: number;
  rating: { count: number; average: number } | null;
  icon: string | null;
  author: number | null;
  tested: string[];
  updated: string | null;
  released: string | null;
  external: boolean;
  premium: boolean;
  proxy: boolean;
  likes: number | null;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const unix = (v: unknown) => {
  const n = num(v);
  return n ? new Date(n * 1000).toISOString() : null;
};

/** A data: URL for Spiget's base64 icon (PNG or JPEG), or null; never a remote URL. */
export function iconData(icon: unknown): string | null {
  const d = (icon as { data?: unknown } | null)?.data;
  if (typeof d !== 'string' || d.length < 16 || d.length > 400_000 || !/^[A-Za-z0-9+/=]+$/.test(d))
    return null;
  const mime = d.startsWith('/9j/') ? 'image/jpeg' : d.startsWith('iVBOR') ? 'image/png' : null;
  return mime ? `data:${mime};base64,${d}` : null;
}

export function parseResource(r: Record<string, unknown>): SpigotResource | null {
  const id = num(r.id);
  if (!id || id <= 0) return null;
  const rating = r.rating as { count?: unknown; average?: unknown } | undefined;
  return {
    id,
    name: str(r.name).trim() || `Resource ${id}`,
    tag: str(r.tag).trim(),
    downloads: num(r.downloads) ?? 0,
    rating:
      rating && num(rating.count)
        ? { count: num(rating.count) ?? 0, average: num(rating.average) ?? 0 }
        : null,
    icon: iconData(r.icon),
    author: num((r.author as { id?: unknown } | undefined)?.id),
    tested: Array.isArray(r.testedVersions)
      ? (r.testedVersions as unknown[]).filter(
          (v): v is string => typeof v === 'string' && /^[0-9.]{1,12}$/.test(v),
        )
      : [],
    updated: unix(r.updateDate),
    released: unix(r.releaseDate),
    external: r.external === true,
    premium: r.premium === true,
    proxy: num((r.category as { id?: unknown } | undefined)?.id) === PROXY_CATEGORY,
    likes: num(r.likes),
  };
}

/** The SpigotMC page of a resource. */
export const spigotPage = (id: number) => `https://www.spigotmc.org/resources/${id}/`;
/** What Wings pulls: Spiget's download route (only for resources that aren't external or premium). */
export const spigotDownload = (id: number) => `${SPIGET}/resources/${id}/download`;

/** A Spigot resource as a marketplace listing (provider `spigot`). Proxy plugins are tagged bungeecord. */
export function toListing(r: SpigotResource, authorName?: string | null): Listing {
  return {
    provider: 'spigot',
    project_id: String(r.id),
    slug: String(r.id),
    title: r.name,
    description: r.tag,
    author: authorName || 'SpigotMC',
    downloads: r.downloads,
    icon_url: r.icon,
    categories: r.proxy ? ['bungeecord'] : ['spigot', 'paper'],
    versions: r.tested,
    page_url: spigotPage(r.id),
    follows: r.likes,
    date_modified: r.updated,
    date_created: r.released,
    category: 'plugin',
    external: r.external || r.premium,
  };
}

async function get(path: string, signal?: AbortSignal): Promise<{ body: unknown; pages: number | null }> {
  let r: Response;
  try {
    r = await fetch(`${SPIGET}${path}`, {
      signal,
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Couldn’t reach SpigotMC.');
  }
  // Spiget answers 404 for a search without matches
  if (r.status === 404) return { body: [], pages: 0 };
  if (!r.ok) throw new Error(`SpigotMC answered HTTP ${r.status}.`);
  const header = r.headers.get('x-page-count');
  return { body: await r.json(), pages: header == null ? null : num(Number(header)) };
}

const SORT: Record<string, string> = {
  downloads: '-downloads',
  updated: '-updateDate',
  newest: '-releaseDate',
  follows: '-likes',
  relevance: '-downloads',
};

/** One page of SpigotMC plugins: a search when `q` is set, else the whole list; `total` is approximate. */
export async function searchSpigot(
  p: { q?: string; sort?: string; page: number; size: number },
  signal?: AbortSignal,
): Promise<{ hits: SpigotResource[]; total: number; hasMore: boolean }> {
  const u = new URLSearchParams({
    size: String(Math.min(Math.max(p.size, 1), 50)),
    page: String(Math.max(p.page, 0) + 1),
    sort: SORT[p.sort ?? 'downloads'] ?? '-downloads',
    fields: FIELDS,
  });
  const q = (p.q ?? '')
    .trim()
    .replace(/[/\\?#%]/g, ' ')
    .trim();
  const path = q ? `/search/resources/${encodeURIComponent(q)}?field=name&${u}` : `/resources?${u}`;
  const { body, pages } = await get(path, signal);
  const hits = (Array.isArray(body) ? body : [])
    .map((x) => parseResource(x as Record<string, unknown>))
    .filter((x): x is SpigotResource => !!x);
  const size = Math.min(Math.max(p.size, 1), 50);
  const count = Array.isArray(body) ? body.length : 0;
  const hasMore = count > 0 && (pages == null ? count === size : p.page + 1 < pages);
  return { hits, total: hasMore && pages ? pages * size : p.page * size + hits.length, hasMore };
}

export async function getSpigot(id: number, signal?: AbortSignal) {
  const { body } = await get(`/resources/${Math.trunc(id)}?fields=${FIELDS},description,links`, signal);
  const r = parseResource(body as Record<string, unknown>);
  if (!r) throw new Error('This SpigotMC resource doesn’t exist.');
  const desc = str((body as { description?: unknown }).description);
  let html = '';
  try {
    html = new TextDecoder().decode(Uint8Array.from(atob(desc), (c) => c.charCodeAt(0)));
  } catch {
    html = '';
  }
  return { ...r, html, text: htmlToText(html) };
}

export async function getSpigotAuthor(id: number, signal?: AbortSignal): Promise<string | null> {
  const { body } = await get(`/authors/${Math.trunc(id)}?fields=name`, signal);
  return str((body as { name?: unknown }).name) || null;
}

/** A SpigotMC review (Spiget `ResourceReview`: `message` and `responseMessage` are base64 HTML, `date` unix seconds,
 * `rating.average` the stars) [Verified: live API 2026-11-30, /v2/resources/9089/reviews]. */
export interface SpigotReview {
  id: number;
  author: number | null;
  rating: number;
  text: string;
  /** The author's reply, when they wrote one. */
  reply: string | null;
  version: string | null;
  date: string | null;
}

const b64text = (v: unknown) => {
  const d = str(v);
  if (!d) return '';
  try {
    return htmlToText(new TextDecoder().decode(Uint8Array.from(atob(d), (c) => c.charCodeAt(0))));
  } catch {
    return '';
  }
};

export function parseReview(r: Record<string, unknown>): SpigotReview | null {
  const id = num(r.id);
  const stars = num((r.rating as { average?: unknown } | undefined)?.average);
  if (!id || stars === null) return null;
  return {
    id,
    author: num((r.author as { id?: unknown } | undefined)?.id),
    rating: Math.min(5, Math.max(1, Math.round(stars))),
    text: b64text(r.message),
    reply: b64text(r.responseMessage) || null,
    version: str(r.version).trim() || null,
    date: unix(r.date),
  };
}

/** A page of a resource's reviews, newest first (`pages`: from Spiget's X-Page-Count). */
export async function getSpigotReviews(id: number, page = 1, size = 10, signal?: AbortSignal) {
  const { body, pages } = await get(
    `/resources/${Math.trunc(id)}/reviews?size=${size}&page=${Math.max(1, Math.trunc(page))}&sort=-date`,
    signal,
  );
  const reviews = (Array.isArray(body) ? body : [])
    .map((x) => parseReview(x as Record<string, unknown>))
    .filter((x): x is SpigotReview => !!x);
  return { reviews, pages: pages ?? 1 };
}

/** Spigot descriptions are HTML from strangers: keep the words and line breaks, drop every tag. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

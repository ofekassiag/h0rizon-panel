import type { Hit, Kind, Version, VersionFile } from './modrinth';
import { validateName } from './paths';

/**
 * Marketplace providers served by the H0rizon extension v0.5 (`/api/client/h0rizon/market/...`, plan.md §29):
 * Modrinth, Hangar (PaperMC) and CurseForge (only when an admin stored an API key). The extension fetches the
 * provider APIs server-side and returns Modrinth-shaped results, so the Add-ons page renders them all alike.
 * Without v0.5 the providers route is a 404 and the page keeps calling Modrinth from the browser (lib/modrinth.ts).
 *
 * Installing is unchanged: Wings pulls the file (`files/pull`), then `files/fingerprint` is compared with the
 * provider's checksum. The extension already vets every file; the browser checks the host and name again.
 */
export type ProviderId = 'modrinth' | 'hangar' | 'curseforge' | 'ftb' | 'atlauncher';
export type ProviderInfo = { id: ProviderId; name: string; enabled: boolean; kinds: Kind[] };

/** Download hosts per provider (https only); must match `Provider::download_hosts` in the extension. */
export const PROVIDER_HOSTS: Record<ProviderId, string[]> = {
  modrinth: ['cdn.modrinth.com'],
  hangar: ['hangarcdn.papermc.io'],
  curseforge: ['edge.forgecdn.net', 'mediafilez.forgecdn.net'],
  ftb: ['files.feed-the-beast.com', 'cdn.feed-the-beast.com', 'edge.forgecdn.net'],
  atlauncher: [
    'download.nodecdn.net',
    'edge.forgecdn.net',
    'media.forgecdn.net',
    'mediafilez.forgecdn.net',
    'cdn.modrinth.com',
  ],
};

/** Hangar's platforms, as loader names the extension maps to PAPER / VELOCITY / WATERFALL. */
export const HANGAR_PLATFORMS = [
  { value: 'paper', label: 'Paper' },
  { value: 'velocity', label: 'Velocity' },
  { value: 'waterfall', label: 'Waterfall' },
] as const;

const IDS: ProviderId[] = ['modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher'];
const BASE = '/api/client/h0rizon/market';

async function getJson(path: string, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      signal,
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty or non-JSON */
  }
  return { status: r.status, body };
}

const errorText = (b: unknown, fallback: string) =>
  ((b as { errors?: string[] } | null)?.errors ?? []).join(' ') || fallback;

/** The providers, or `null` when the extension is older than v0.5 (404) or answered something unexpected. */
export async function getProviders(signal?: AbortSignal): Promise<ProviderInfo[] | null> {
  const { status, body } = await getJson(`${BASE}/providers`, signal);
  const list = (body as { providers?: unknown } | null)?.providers;
  if (status !== 200 || !Array.isArray(list)) return null;
  const out = list.filter(
    (p): p is ProviderInfo =>
      !!p &&
      IDS.includes((p as ProviderInfo).id) &&
      typeof (p as ProviderInfo).enabled === 'boolean' &&
      Array.isArray((p as ProviderInfo).kinds),
  );
  return out.length ? out : null;
}

function query(kind: Kind, loaders: string[], gameVersion: string, extra: Record<string, string> = {}) {
  const p = new URLSearchParams({ kind, ...extra });
  if (loaders.length) p.set('loaders', loaders.join(','));
  if (gameVersion.trim()) p.set('game_version', gameVersion.trim());
  return p;
}

export async function searchProvider(
  provider: ProviderId,
  q: string,
  kind: Kind,
  loaders: string[],
  gameVersion: string,
  offset = 0,
  signal?: AbortSignal,
): Promise<{ hits: Hit[]; total_hits: number; offset: number }> {
  const p = query(kind, loaders, gameVersion, { q: q.trim(), offset: String(offset) });
  const { status, body } = await getJson(`${BASE}/${provider}/search?${p}`, signal);
  if (status !== 200 || !Array.isArray((body as { hits?: unknown })?.hits))
    throw new Error(errorText(body, `Search failed (${status})`));
  return body as { hits: Hit[]; total_hits: number; offset: number };
}

export async function providerVersions(
  provider: ProviderId,
  projectId: string,
  kind: Kind,
  loaders: string[],
  gameVersion: string,
): Promise<Version[]> {
  const p = query(kind, loaders, gameVersion);
  const { status, body } = await getJson(
    `${BASE}/${provider}/projects/${encodeURIComponent(projectId)}/versions?${p}`,
  );
  const vs = (body as { versions?: unknown } | null)?.versions;
  if (status !== 200 || !Array.isArray(vs))
    throw new Error(errorText(body, `Could not load versions (${status})`));
  return vs as Version[];
}

/** The checksum to verify with: the strongest one the provider gave (Wings fingerprints all four; md5 is all
 * ATLauncher gives). */
export function checksum(
  f: VersionFile,
): { algorithm: 'sha512' | 'sha256' | 'sha1' | 'md5'; value: string } | null {
  const h = f.hashes;
  if (/^[0-9a-f]{128}$/i.test(h.sha512 ?? '')) return { algorithm: 'sha512', value: h.sha512 as string };
  if (/^[0-9a-f]{64}$/i.test(h.sha256 ?? '')) return { algorithm: 'sha256', value: h.sha256 as string };
  if (/^[0-9a-f]{40}$/i.test(h.sha1 ?? '')) return { algorithm: 'sha1', value: h.sha1 as string };
  if (/^[0-9a-f]{32}$/i.test(h.md5 ?? '')) return { algorithm: 'md5', value: h.md5 as string };
  return null;
}

/** Same rules as lib/modrinth `installable`, per provider: host allowlist, safe name, a checksum. */
export function installableFrom(
  provider: ProviderId,
  v: Version,
  providerName: string,
): { file: VersionFile } | { error: string } {
  const f = v.files.find((x) => x.primary) ?? v.files[0];
  if (!f) return { error: v.unavailable || 'This version has no files.' };
  let host = '';
  try {
    const u = new URL(f.url);
    host = u.protocol === 'https:' && !u.port && !u.username ? u.hostname : '';
  } catch {
    /* invalid */
  }
  if (!PROVIDER_HOSTS[provider].includes(host))
    return { error: `The download is not hosted on ${providerName}.` };
  if (validateName(f.filename) || f.filename !== f.filename.trim())
    return { error: 'The file name is not safe.' };
  if (!checksum(f)) return { error: `${providerName} gave no checksum for this file.` };
  return { file: f };
}

/** Newest release first, then newest installable, then newest overall. */
export function pickInstallable(vs: Version[]): Version | null {
  const ok = (v: Version) => v.files.length > 0;
  return vs.find((v) => ok(v) && (v.version_type ?? 'release') === 'release') ?? vs.find(ok) ?? vs[0] ?? null;
}

/** Project page on the provider's site (from the extension), else Modrinth's URL scheme. */
export const pageUrl = (h: Hit, kind: Kind) =>
  h.page_url && /^https:\/\//.test(h.page_url)
    ? h.page_url
    : `https://modrinth.com/${kind}/${encodeURIComponent(h.slug)}`;

/* ---------- Admin: CurseForge API key (extension v0.5) ---------- */

const CF = '/api/admin/h0rizon/market/curseforge';

/** Whether a key is stored and CurseForge takes it (`accepted`: false = refused, null = unknown); `null` = extension
 * older than v0.5. The key itself is never sent back. */
export async function getCurseForgeStatus(): Promise<{
  configured: boolean;
  accepted?: boolean | null;
} | null> {
  const { status, body } = await getJson(CF);
  if (status === 404) return null;
  if (status !== 200 || typeof (body as { configured?: unknown })?.configured !== 'boolean')
    throw new Error(errorText(body, `Could not load the CurseForge setting (${status})`));
  return body as { configured: boolean; accepted?: boolean | null };
}

/** Store a key, or `null` to remove it. */
export async function putCurseForgeKey(
  apiKey: string | null,
): Promise<{ configured: boolean; accepted?: boolean | null }> {
  const r = await globalThis.fetch(
    new Request(new URL(CF, globalThis.location?.origin ?? 'http://localhost'), {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ api_key: apiKey }),
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty */
  }
  if (r.status !== 200) throw new Error(errorText(body, `Saving failed (${r.status})`));
  return body as { configured: boolean; accepted?: boolean | null };
}

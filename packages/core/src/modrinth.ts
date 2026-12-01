import { validateName } from './paths';

/**
 * Minimal Modrinth API v2 client (https://docs.modrinth.com/api/), used by the server Add-ons page.
 * Called from the browser, so it needs `https://api.modrinth.com` in the panel CSP `connect-src`
 * (owner action #12; until then every call fails and the page says so). Downloads never go through
 * the browser: Wings fetches the file (`files/pull`) and we check Modrinth's sha512 afterwards.
 */
export const MODRINTH = 'https://api.modrinth.com/v2';
/** Only files from Modrinth's CDN are ever handed to Wings, whatever the API returns. */
export const ALLOWED_DOWNLOAD_HOSTS = ['cdn.modrinth.com'];

export type Kind = 'plugin' | 'mod';
export const KINDS: Record<Kind, { label: string; folder: string; loaders: string[] }> = {
  plugin: { label: 'Plugins', folder: '/plugins', loaders: ['paper', 'purpur', 'spigot', 'bukkit', 'folia'] },
  mod: { label: 'Mods', folder: '/mods', loaders: ['fabric', 'forge', 'neoforge', 'quilt'] },
};

export type Hit = {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  icon_url?: string | null;
  categories?: string[];
  versions?: string[];
  /** provider project page (extension v0.5 results) */
  page_url?: string | null;
};
export type VersionFile = {
  url: string;
  filename: string;
  size: number;
  primary: boolean;
  hashes: { sha512?: string; sha256?: string; sha1?: string; md5?: string };
};
export type Version = {
  id: string;
  name: string;
  version_number: string;
  version_type?: string;
  game_versions: string[];
  loaders: string[];
  date_published?: string;
  files: VersionFile[];
  dependencies?: {
    project_id?: string | null;
    version_id?: string | null;
    dependency_type: string;
    /** display name (Hangar, via extension v0.5) */
    name?: string | null;
    /** why it is needed, only for entries from the extension's own list (`source: 'known'`) */
    note?: string | null;
    /** `known` = added from H0rizon's list of requirements a provider can't express; absent = the provider said so */
    source?: string | null;
    /** where to get it when it isn't on the provider (https) */
    url?: string | null;
  }[];
  /** why nothing is installable (extension v0.5) */
  unavailable?: string | null;
};

/** Search URL with Modrinth facets: AND of groups, OR inside a group. */
export function searchUrl(q: string, kind: Kind, loaders: string[], gameVersion: string, offset = 0) {
  const facets: string[][] = [[`project_type:${kind}`]];
  if (loaders.length) facets.push(loaders.map((l) => `categories:${l}`));
  if (gameVersion.trim()) facets.push([`versions:${gameVersion.trim()}`]);
  const p = new URLSearchParams({
    query: q.trim(),
    facets: JSON.stringify(facets),
    limit: '20',
    offset: String(offset),
    index: q.trim() ? 'relevance' : 'downloads',
  });
  return `${MODRINTH}/search?${p}`;
}

export function versionsUrl(projectId: string, loaders: string[], gameVersion: string) {
  const p = new URLSearchParams();
  if (loaders.length) p.set('loaders', JSON.stringify(loaders));
  if (gameVersion.trim()) p.set('game_versions', JSON.stringify([gameVersion.trim()]));
  return `${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${p}`;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal, credentials: 'omit', headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Modrinth answered ${r.status}`);
  return (await r.json()) as T;
}

export const searchModrinth = (url: string, signal?: AbortSignal) =>
  getJson<{ hits: Hit[]; total_hits: number; offset: number }>(url, signal);
export const projectVersions = (url: string, signal?: AbortSignal) => getJson<Version[]>(url, signal);

/** Newest release first, then newest overall (the API already sorts by date). */
export function pickVersion(vs: Version[]): Version | null {
  return vs.find((v) => (v.version_type ?? 'release') === 'release') ?? vs[0] ?? null;
}

/** The file to install, or a reason it can't be: primary file, CDN host, safe name, sha512 present. */
export function installable(v: Version): { file: VersionFile } | { error: string } {
  const f = v.files.find((x) => x.primary) ?? v.files[0];
  if (!f) return { error: 'This version has no files.' };
  let host = '';
  try {
    const u = new URL(f.url);
    host = u.protocol === 'https:' ? u.hostname : '';
  } catch {
    /* invalid */
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.includes(host)) return { error: 'The download is not hosted on Modrinth.' };
  if (validateName(f.filename) || f.filename !== f.filename.trim())
    return { error: 'The file name is not safe.' };
  if (!/^[0-9a-f]{128}$/i.test(f.hashes.sha512 ?? ''))
    return { error: 'Modrinth gave no checksum for this file.' };
  return { file: f };
}

/** Whether the browser may talk to Modrinth at all (CSP / network). */
export async function modrinthReachable(signal?: AbortSignal): Promise<boolean> {
  try {
    await getJson<unknown>(`${MODRINTH}/tag/loader`, signal);
    return true;
  } catch {
    return false;
  }
}

/** Project ids this version requires (Modrinth `dependency_type: required`). */
export const requiredDeps = (v: Version) => [
  ...new Set(
    (v.dependencies ?? [])
      .filter((d) => d.dependency_type === 'required' && d.project_id)
      .map((d) => d.project_id as string),
  ),
];

/** Titles for project ids (`GET /v2/projects?ids=[…]`). */
export async function projectTitles(
  ids: string[],
  signal?: AbortSignal,
): Promise<{ id: string; title: string; slug: string }[]> {
  if (!ids.length) return [];
  return getJson(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify(ids.slice(0, 50)))}`, signal);
}

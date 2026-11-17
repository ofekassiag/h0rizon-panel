/**
 * MCJars (https://mcjars.app/api, owner choice 2026-11-17): the list of Minecraft server software, its versions
 * (release or snapshot, release date, Java) and builds, each with the steps that install it (download a file,
 * unzip an archive, remove a path). Read from the browser: `https://mcjars.app` is in the panel CSP connect-src
 * (owner approval 2026-11-17) and the API answers with `access-control-allow-origin: *`. Downloads never go
 * through the browser: Wings fetches each file (`files/pull`). [Verified: live API 2026-11-17, GET /api/v2/types,
 * /api/v2/builds/{TYPE}?fields=…, /api/v2/builds/{TYPE}/{version}?fields=…, /api/v1/build/{id}.]
 *
 * MCJars data is third-party: every step is checked here before anything acts on it (https URLs only, plain
 * relative paths without `..`), and unknown step kinds refuse the whole build.
 */
import type { SoftwareKind } from './instances';

export const MCJARS = 'https://mcjars.app/api';

export type TypeGroup = 'recommended' | 'established' | 'experimental' | 'miscellaneous';

export interface McType {
  /** MCJars id, e.g. PAPER, NEOFORGE, VELOCITY_CTD */
  id: string;
  /** what instance.json stores as `software`: the id in lower case (paper, neoforge, velocity_ctd) */
  slug: string;
  name: string;
  icon: string | null;
  color: string | null;
  description: string;
  kind: SoftwareKind;
  group: TypeGroup;
  deprecated: boolean;
  experimental: boolean;
  /** versions of Minecraft (or of the proxy, for proxies) */
  versions: number;
}

export interface McVersion {
  id: string;
  snapshot: boolean;
  /** still maintained by the software's authors */
  supported: boolean;
  java: number | null;
  created: string | null;
  builds: number;
  latestBuild: number | null;
}

export interface McBuildRow {
  id: number;
  name: string;
  number: number | null;
  experimental: boolean;
  created: string | null;
}

export type Step =
  | { type: 'download'; url: string; file: string; size: number | null }
  | { type: 'unzip'; file: string; location: string }
  | { type: 'remove'; location: string };

export interface McBuild extends McBuildRow {
  type: string;
  version: string;
  java: number | null;
  size: number | null;
  /** groups of steps, run in order (a group's steps may run together) */
  steps: Step[][];
}

const kindOf = (categories: string[]): SoftwareKind =>
  categories.includes('proxy')
    ? 'proxy'
    : categories.includes('modded')
      ? 'modded'
      : categories.includes('plugins')
        ? 'plugins'
        : 'vanilla';

const str = (v: unknown) => (typeof v === 'string' ? v : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const https = (v: unknown) => {
  const s = str(v);
  if (!s) return null;
  try {
    return new URL(s).protocol === 'https:' ? s : null;
  } catch {
    return null;
  }
};

/** `GET /api/v2/types` → every type except limbo servers, in MCJars' own groups and order. */
export function parseTypes(body: unknown): McType[] {
  const groups = (body as { types?: Record<string, Record<string, Record<string, unknown>>> })?.types ?? {};
  const out: McType[] = [];
  for (const [group, types] of Object.entries(groups)) {
    if (!['recommended', 'established', 'experimental', 'miscellaneous'].includes(group)) continue;
    for (const [id, t] of Object.entries(types ?? {})) {
      if (!/^[A-Z0-9_]{2,40}$/.test(id)) continue;
      const cats = Array.isArray(t.categories)
        ? (t.categories as unknown[]).filter((c) => typeof c === 'string')
        : [];
      if ((cats as string[]).includes('limbo')) continue;
      const versions = (t.versions ?? {}) as { minecraft?: number; project?: number };
      out.push({
        id,
        slug: id.toLowerCase(),
        name: str(t.name) ?? id,
        icon: https(t.icon),
        color: /^#[0-9a-f]{6}$/i.test(str(t.color) ?? '') ? (t.color as string) : null,
        description: str(t.description) ?? '',
        kind: kindOf(cats as string[]),
        group: group as TypeGroup,
        deprecated: t.deprecated === true,
        experimental: t.experimental === true || group === 'experimental',
        versions: (versions.project || versions.minecraft) ?? 0,
      });
    }
  }
  return out;
}

/** `GET /api/v2/builds/{TYPE}?fields=id` → versions, newest first. */
export function parseVersions(body: unknown): McVersion[] {
  const builds = (body as { builds?: Record<string, Record<string, unknown>> })?.builds ?? {};
  return Object.entries(builds)
    .map(([id, v]) => ({
      id,
      snapshot: v.type === 'SNAPSHOT',
      supported: v.supported !== false,
      java: num(v.java),
      created: str(v.created),
      builds: num(v.builds) ?? 0,
      latestBuild: num((v.latest as { id?: unknown } | undefined)?.id),
    }))
    .filter((v) => /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,47}$/.test(v.id))
    .sort((a, b) => (b.created ?? '').localeCompare(a.created ?? '') || b.id.localeCompare(a.id));
}

/** `GET /api/v2/builds/{TYPE}/{version}?fields=…` → builds, newest first. */
export function parseBuilds(body: unknown): McBuildRow[] {
  const list = (body as { builds?: Record<string, unknown>[] })?.builds ?? [];
  return list
    .map((b) => ({
      id: num(b.id) ?? 0,
      name: str(b.name) ?? '',
      number: num(b.buildNumber),
      experimental: b.experimental === true,
      created: str(b.created),
    }))
    .filter((b) => b.id > 0)
    .sort((a, b) => (b.created ?? '').localeCompare(a.created ?? '') || b.id - a.id);
}

/** A relative path inside the instance folder: `server.jar`, `cache/original.jar`, `.`; never absolute or `..`. */
export function safeRel(p: unknown): string | null {
  const s = str(p);
  if (s === null) return null;
  if (s === '.' || s === './') return '.';
  if (
    !s ||
    s.length > 200 ||
    s.startsWith('/') ||
    s.includes('\\') ||
    [...s].some((c) => c.charCodeAt(0) < 32)
  )
    return null;
  const parts = s.replace(/^\.\//, '').split('/');
  if (parts.some((x) => !x || x === '.' || x === '..')) return null;
  return parts.join('/');
}

/** `GET /api/v1/build/{id}` → the build with checked steps; throws when a step is unsafe or unknown. */
export function parseBuild(body: unknown): McBuild {
  const b = (body as { build?: Record<string, unknown> })?.build;
  if (!b || typeof b.id !== 'number') throw new Error('MCJars returned no build.');
  const groups = Array.isArray(b.installation) ? (b.installation as unknown[][]) : [];
  const steps: Step[][] = groups.map((g) =>
    (Array.isArray(g) ? g : []).map((raw) => {
      const s = raw as Record<string, unknown>;
      if (s.type === 'download') {
        const url = https(s.url);
        const file = safeRel(s.file);
        if (!url || !file || file === '.')
          throw new Error('This build has a download MCJars can’t vouch for.');
        return { type: 'download', url, file, size: num(s.size) };
      }
      if (s.type === 'unzip') {
        const file = safeRel(s.file);
        const location = safeRel(s.location);
        if (!file || file === '.' || !location) throw new Error('This build unpacks to an unsafe place.');
        return { type: 'unzip', file, location };
      }
      if (s.type === 'remove') {
        const location = safeRel(s.location);
        if (!location || location === '.') throw new Error('This build removes an unsafe path.');
        return { type: 'remove', location };
      }
      throw new Error(`This build needs a step the panel can’t run (${String(s.type)}).`);
    }),
  );
  if (!steps.flat().some((s) => s.type === 'download'))
    throw new Error('This build has nothing to download.');
  return {
    id: b.id,
    name: str(b.name) ?? '',
    number: num(b.buildNumber),
    experimental: b.experimental === true,
    created: str(b.created),
    type: str(b.type) ?? '',
    version: str(b.projectVersionId) ?? str(b.versionId) ?? '',
    java: num(b.java),
    size: num(b.jarSize) ?? num(b.zipSize),
    steps,
  };
}

async function get(path: string, signal?: AbortSignal): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(`${MCJARS}${path}`, {
      signal,
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Couldn’t reach MCJars. Check your connection and try again.');
  }
  const body = await r.json().catch(() => null);
  if (!r.ok || (body as { success?: boolean } | null)?.success === false)
    throw new Error(
      ((body as { errors?: string[] } | null)?.errors ?? [])[0] ?? `MCJars answered HTTP ${r.status}.`,
    );
  return body;
}

const T = (id: string) => {
  if (!/^[A-Z0-9_]{2,40}$/.test(id)) throw new Error('Unknown software.');
  return id;
};
const V = (v: string) => {
  if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,47}$/.test(v)) throw new Error('Unknown version.');
  return encodeURIComponent(v);
};

export const fetchTypes = (signal?: AbortSignal) => get('/v2/types', signal).then(parseTypes);
export const fetchVersions = (type: string, signal?: AbortSignal) =>
  get(`/v2/builds/${T(type)}?fields=id`, signal).then(parseVersions);
export const fetchBuilds = (type: string, version: string, signal?: AbortSignal) =>
  get(`/v2/builds/${T(type)}/${V(version)}?fields=id,name,buildNumber,experimental,created`, signal).then(
    parseBuilds,
  );
export const fetchBuild = (id: number, signal?: AbortSignal) => {
  if (!Number.isInteger(id) || id <= 0) throw new Error('Unknown build.');
  return get(`/v1/build/${id}`, signal).then(parseBuild);
};

/** MCJars type id for what an instance.json or egg calls its software (`paper` → PAPER). */
export const typeIdOf = (software: string) =>
  software
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_');

import type { CategoryId, ListingVersion } from '@/lib/marketCatalog';

/**
 * Compatibility between a marketplace version and an install target (MARKETPLACE_PLAN.md §7 step 2 and the
 * fix-it helper, §13 #5). Pure, so it is unit-tested and shared by the item page, the category grid and the
 * instance Content tab. The extension's engine (v0.7) runs the same rules server-side before installing.
 */
export interface TargetProfile {
  serverId: string;
  serverName: string;
  /** instance slug on multi-instance servers, null for a classic server */
  instance: string | null;
  instanceName?: string | null;
  /** folder the game runs in (`/` or `/instances/<slug>`) */
  root: string;
  /** paper | purpur | vanilla | fabric | quilt | forge | neoforge | folia | velocity | waterfall | bungeecord | spigot */
  software: string | null;
  /** Minecraft version, when known */
  version: string | null;
  active?: boolean;
}

export type CompatStatus = 'compatible' | 'needs_deps' | 'outdated' | 'incompatible' | 'unknown';

export type Fix =
  | { kind: 'other-version'; label: string; versionId: string }
  | { kind: 'new-instance'; label: string; software: string; version: string | null }
  | { kind: 'install-deps'; label: string }
  | { kind: 'pick-target'; label: string };

export interface Compat {
  status: CompatStatus;
  reasons: string[];
  fixes: Fix[];
  /** the version to install for this target, when there is one */
  best: ListingVersion | null;
}

const PLUGIN_LOADERS_FOR: Record<string, string[]> = {
  paper: ['paper', 'spigot', 'bukkit'],
  purpur: ['purpur', 'paper', 'spigot', 'bukkit'],
  spigot: ['spigot', 'bukkit'],
  folia: ['folia'],
  velocity: ['velocity'],
  waterfall: ['waterfall', 'bungeecord'],
  bungeecord: ['bungeecord'],
};
const MOD_LOADERS_FOR: Record<string, string[]> = {
  fabric: ['fabric'],
  quilt: ['quilt', 'fabric'],
  forge: ['forge'],
  neoforge: ['neoforge'],
};
const PROXIES = new Set(['velocity', 'waterfall', 'bungeecord']);
const LABEL: Record<string, string> = {
  paper: 'Paper',
  purpur: 'Purpur',
  spigot: 'Spigot',
  folia: 'Folia',
  velocity: 'Velocity',
  waterfall: 'Waterfall',
  bungeecord: 'BungeeCord',
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
  vanilla: 'Vanilla',
  bukkit: 'Bukkit',
};
export const softwareName = (s: string | null | undefined) => (s ? (LABEL[s] ?? s) : 'unknown software');
/** Software the instance installer can set up today (ADR 0007 egg). */
export const INSTALLABLE_SOFTWARE = ['paper', 'purpur', 'vanilla', 'fabric'];

/** Loaders a target accepts for a category; null = any (datapacks, resource packs, worlds). */
export function loadersFor(category: CategoryId, software: string | null): string[] | null {
  const s = software ?? '';
  if (category === 'plugin') return PLUGIN_LOADERS_FOR[s] ?? [];
  if (category === 'mod' || category === 'modpack') return MOD_LOADERS_FOR[s] ?? [];
  return null;
}

/** The software a version needs, for the "create an instance for it" fix. */
function softwareFor(category: CategoryId, loaders: string[]): string | null {
  if (category === 'plugin') {
    if (loaders.some((l) => ['paper', 'spigot', 'bukkit'].includes(l))) return 'paper';
    if (loaders.includes('purpur')) return 'purpur';
    return null; // proxies and folia: not installable by the instance installer
  }
  if (category === 'mod' || category === 'modpack') return loaders.includes('fabric') ? 'fabric' : null;
  return null;
}

const isRelease = (v: ListingVersion) => (v.version_type ?? 'release') === 'release';
const installableFiles = (v: ListingVersion) => v.files.length > 0;

/** Sort newest first by publish date (provider order is usually already newest first). */
const newest = (vs: ListingVersion[]) =>
  [...vs].sort((a, b) => (b.date_published ?? '').localeCompare(a.date_published ?? ''));

export function checkCompat(
  category: CategoryId,
  versions: ListingVersion[],
  target: TargetProfile | null,
  opts: { installedVersionId?: string | null; channel?: 'release' | 'beta' } = {},
): Compat {
  const all = newest(versions);
  if (!target)
    return {
      status: 'unknown',
      reasons: ['Pick where to install it to check compatibility.'],
      fixes: [{ kind: 'pick-target', label: 'Choose a server' }],
      best: all.find((v) => isRelease(v) && installableFiles(v)) ?? all.find(installableFiles) ?? null,
    };
  const reasons: string[] = [];
  const fixes: Fix[] = [];
  const where = target.instanceName || target.instance || target.serverName;

  if (PROXIES.has(target.software ?? '') && category !== 'plugin')
    return {
      status: 'incompatible',
      reasons: [`${where} is a ${softwareName(target.software)} proxy; proxies only run proxy plugins.`],
      fixes: [],
      best: null,
    };

  const accepts = loadersFor(category, target.software);
  const loaderOk = (v: ListingVersion) => accepts === null || v.loaders.some((l) => accepts.includes(l));
  const gameOk = (v: ListingVersion) =>
    !target.version || !v.game_versions.length || v.game_versions.includes(target.version);
  const channelOk = (v: ListingVersion) => opts.channel === 'beta' || isRelease(v);

  if (accepts !== null && accepts.length === 0) {
    const need = softwareFor(
      category,
      all.flatMap((v) => v.loaders),
    );
    reasons.push(
      target.software
        ? `${where} runs ${softwareName(target.software)}, which can't load ${category === 'plugin' ? 'plugins' : 'mods'}.`
        : `The software on ${where} is unknown.`,
    );
    if (need)
      fixes.push({
        kind: 'new-instance',
        label: `Create a ${softwareName(need)} instance for it`,
        software: need,
        version: target.version,
      });
    return { status: 'incompatible', reasons, fixes, best: null };
  }

  const forLoader = all.filter(loaderOk);
  if (!forLoader.length) {
    const loaders = [...new Set(all.flatMap((v) => v.loaders))];
    reasons.push(
      `No version works on ${softwareName(target.software)}${loaders.length ? `; it supports ${loaders.map(softwareName).join(', ')}` : ''}.`,
    );
    const need = softwareFor(category, loaders);
    if (need && need !== target.software)
      fixes.push({
        kind: 'new-instance',
        label: `Create a ${softwareName(need)} instance for it`,
        software: need,
        version: target.version,
      });
    return { status: 'incompatible', reasons, fixes, best: null };
  }

  const matching = forLoader.filter((v) => gameOk(v) && installableFiles(v));
  const best = matching.find(channelOk) ?? null;
  if (!best) {
    const other =
      forLoader.find((v) => installableFiles(v) && channelOk(v)) ?? forLoader.find(installableFiles);
    const unavailable = forLoader.find((v) => gameOk(v) && !installableFiles(v));
    if (unavailable?.unavailable) reasons.push(unavailable.unavailable);
    else if (matching.length)
      reasons.push(`Only pre-release versions exist for Minecraft ${target.version}.`);
    else reasons.push(`No version supports Minecraft ${target.version}.`);
    if (other) {
      const gv = other.game_versions.slice(-3).join(', ');
      fixes.push({
        kind: 'other-version',
        label: `Use ${other.version_number} (for ${gv}) anyway`,
        versionId: other.id,
      });
      const need = softwareFor(category, other.loaders) ?? target.software;
      const mc = other.game_versions.at(-1) ?? null;
      if (need && mc && INSTALLABLE_SOFTWARE.includes(need))
        fixes.push({
          kind: 'new-instance',
          label: `Create a ${softwareName(need)} ${mc} instance for it`,
          software: need,
          version: mc,
        });
    }
    return { status: 'incompatible', reasons, fixes, best: null };
  }

  const required = (best.dependencies ?? []).filter((d) => d.dependency_type === 'required');
  if (opts.installedVersionId && opts.installedVersionId !== best.id) {
    const installed = all.find((v) => v.id === opts.installedVersionId);
    if (!installed || (installed.date_published ?? '') < (best.date_published ?? ''))
      return { status: 'outdated', reasons: [`${best.version_number} is available.`], fixes: [], best };
  }
  if (required.length) {
    fixes.push({
      kind: 'install-deps',
      label: `Install ${required.length} required ${required.length === 1 ? 'dependency' : 'dependencies'} too`,
    });
    return {
      status: 'needs_deps',
      reasons: [`Needs ${required.length} other ${required.length === 1 ? 'project' : 'projects'} to work.`],
      fixes,
      best,
    };
  }
  return { status: 'compatible', reasons: [], fixes: [], best };
}

/** Quick check from a search hit alone (no versions loaded): loaders + game versions listed on the project. */
export function hitCompat(
  category: CategoryId,
  hit: { categories?: string[]; versions?: string[] },
  target: TargetProfile | null,
): CompatStatus {
  if (!target) return 'unknown';
  const accepts = loadersFor(category, target.software);
  if (accepts !== null) {
    if (!accepts.length) return 'incompatible';
    // Modrinth lists loaders among a hit's categories; only judge when it does
    const ls = (hit.categories ?? []).filter((c) => Object.keys(LABEL).includes(c));
    if (ls.length && !ls.some((l) => accepts.includes(l))) return 'incompatible';
  }
  if (target.version && hit.versions?.length && !hit.versions.includes(target.version)) return 'incompatible';
  return 'compatible';
}

export const COMPAT_LABEL: Record<CompatStatus, string> = {
  compatible: 'Compatible',
  needs_deps: 'Needs dependencies',
  outdated: 'Update available',
  incompatible: 'Not compatible',
  unknown: 'Pick a server',
};

// A card's quick compatibility verdict for the Marketplace (design system MarketplaceHome: "Works on 1.21.4",
// "Needs …", "Fabric only"), from a listing's loader tags and game versions. The engine's plan (S/plan, see
// marketEngine.ts) is the exact check the install dialog shows. Loader rules as v1 features/market/compat.ts.
import type { CategoryId, Listing } from './marketCatalog';
import type { EngineTarget } from './marketEngine';

/** An install target with the server it lives on. */
export interface MarketTarget extends EngineTarget {
  server: string;
  serverName: string;
}

const LABEL: Record<string, string> = {
  paper: 'Paper',
  purpur: 'Purpur',
  spigot: 'Spigot',
  bukkit: 'Bukkit',
  folia: 'Folia',
  velocity: 'Velocity',
  waterfall: 'Waterfall',
  bungeecord: 'BungeeCord',
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
  vanilla: 'Vanilla',
};
export const softwareName = (s: string | null | undefined) => (s ? (LABEL[s] ?? s) : 'Unknown');

const PLUGIN_LOADERS: Record<string, string[]> = {
  paper: ['paper', 'spigot', 'bukkit'],
  purpur: ['purpur', 'paper', 'spigot', 'bukkit'],
  spigot: ['spigot', 'bukkit'],
  folia: ['folia'],
  velocity: ['velocity'],
  waterfall: ['waterfall', 'bungeecord'],
  bungeecord: ['bungeecord'],
};
const MOD_LOADERS: Record<string, string[]> = {
  fabric: ['fabric'],
  quilt: ['quilt', 'fabric'],
  forge: ['forge'],
  neoforge: ['neoforge'],
};
const ALL_LOADERS = new Set([...Object.values(PLUGIN_LOADERS).flat(), ...Object.values(MOD_LOADERS).flat()]);

/** Loaders a target accepts for a category; null = any (datapacks, resource packs). */
export function loadersFor(category: CategoryId, software: string | null): string[] | null {
  const s = software ?? '';
  if (category === 'plugin') return PLUGIN_LOADERS[s] ?? [];
  if (category === 'mod' || category === 'modpack') return MOD_LOADERS[s] ?? [];
  return null;
}

/** Providers may advertise a major.minor release covering every patch within it. */
export const gameVersionMatches = (listed: string, target: string) =>
  listed === target || target.startsWith(`${listed}.`);

export interface QuickCompat {
  tone: 'ok' | 'wn' | 'no';
  text: string;
  /** what the card's button does */
  action: 'install' | 'setup' | 'none';
  /** no server is picked: nothing was checked, so cards and rows show no chip (the For button says it once) */
  unchecked?: boolean;
}

/**
 * The card's verdict from the listing's tags. `known` is what a real install check (the engine's plan, or an install
 * that failed) found for this item on this target; it wins. Without version data there is no "Should work": the
 * card says it isn't checked yet (owner 2026-11-17: "Should work" showed on things that didn't work).
 */
export function quickCompat(
  l: Listing,
  category: CategoryId,
  t: EngineTarget | null,
  known?: 'ok' | 'no' | null,
): QuickCompat {
  if (known === 'no') return { tone: 'no', text: 'Not compatible', action: 'none' };
  if (category === 'modpack') return { tone: 'wn', text: 'Installs as a new instance', action: 'setup' };
  if (category === 'preset') return { tone: 'wn', text: 'Opens the preset', action: 'none' };
  // worlds have no loader (loadersFor is null): only the Minecraft version is compared below
  if (!t) return { tone: 'wn', text: 'Pick a server to check', action: 'install', unchecked: true };
  const accepts = loadersFor(category, t.software);
  const tags = (l.categories ?? []).filter((c) => ALL_LOADERS.has(c));
  if (accepts !== null) {
    if (!accepts.length)
      return {
        tone: 'no',
        text: `${softwareName(t.software)} can’t load ${category === 'plugin' ? 'plugins' : 'mods'}`,
        action: 'none',
      };
    if (tags.length && !tags.some((x) => accepts.includes(x)))
      return { tone: 'no', text: `${tags.map(softwareName).slice(0, 2).join(' or ')} only`, action: 'none' };
  }
  // "1.21" (Hangar, SpigotMC) covers 1.21.4
  const tv = t.version;
  if (tv && l.versions?.length && !l.versions.some((v) => gameVersionMatches(v, tv)))
    return { tone: 'wn', text: `Not marked for ${t.version}`, action: 'install' };
  if (known === 'ok')
    return { tone: 'ok', text: t.version ? `Works on ${t.version}` : 'Compatible', action: 'install' };
  if (!tv) return { tone: 'wn', text: 'Version unknown', action: 'install' };
  if (!l.versions?.length) return { tone: 'wn', text: 'Not checked yet', action: 'install' };
  return { tone: 'ok', text: `Works on ${tv}`, action: 'install' };
}

export function hueOf(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

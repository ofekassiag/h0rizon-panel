/**
 * One row per project across platforms (owner, 2026-11-17: "if a plugin or any marketplace item is cross-platform,
 * fuse them"). The same project on Modrinth, Hangar and SpigotMC shows once, with every place it's on; installs use
 * the first source the engine can install (Modrinth, then Hangar), else SpigotMC's direct download.
 *
 * Two listings are the same project when their names match after normalising (case, spaces, punctuation, a
 * trailing "x" edition like EssentialsX ≠ Essentials is kept) and, when both name an author, the authors match too or
 * one source is SpigotMC (Spiget doesn't return author names in searches).
 */
import type { Listing } from './marketCatalog';

export interface Source {
  provider: string;
  project_id: string;
  slug: string;
  downloads: number;
  page_url?: string | null;
  categories?: string[];
}

export interface Fused extends Listing {
  /** every platform it's on, preferred first (includes this listing's own) */
  sources: Source[];
}

const ORDER = ['modrinth', 'hangar', 'curseforge', 'spigot'];
const rank = (p?: string) => {
  const i = ORDER.indexOf(p ?? 'modrinth');
  return i < 0 ? ORDER.length : i;
};

/** "LuckPerms", "Luck Perms", "luckperms!" → "luckperms"; trailing edition words are dropped ("WorldEdit for Bukkit"). */
export function nameKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b(for|on)\s+(bukkit|spigot|paper|purpur|folia|minecraft|mc)\b.*$/g, ' ')
    .replace(/\s+[|–—-]\s+.*$|:\s.*$/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
}
const authorKey = (a?: string) => (a ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

const sourceOf = (l: Listing): Source => ({
  provider: l.provider ?? 'modrinth',
  project_id: l.project_id,
  slug: l.slug || l.project_id,
  downloads: l.downloads || 0,
  page_url: l.page_url ?? null,
  categories: l.categories,
});

export const asFused = (l: Listing): Fused => ({ ...l, sources: [sourceOf(l)] });

function same(a: Listing, b: Listing): boolean {
  if (a.category && b.category && a.category !== b.category) return false;
  if (nameKey(a.title) !== nameKey(b.title) || nameKey(a.title).length < 3) return false;
  if ((a.provider ?? 'modrinth') === (b.provider ?? 'modrinth')) return false;
  if (a.provider === 'spigot' || b.provider === 'spigot') return true;
  const x = authorKey(a.author);
  const y = authorKey(b.author);
  return !x || !y || x === y || x.includes(y) || y.includes(x);
}

/**
 * Merges listings from several platforms. Order follows the first appearance in `lists` (pass the preferred
 * platform first); a merged row takes the preferred platform's text and the sum of downloads, and fills in what it
 * lacks (icon, dates) from the others.
 */
export function fuse(lists: Listing[][]): Fused[] {
  const out: Fused[] = [];
  for (const list of lists)
    for (const l of list) {
      const hit = out.find(
        (f) => !f.sources.some((s) => s.provider === (l.provider ?? 'modrinth')) && same(f, l),
      );
      if (!hit) {
        out.push(asFused(l));
        continue;
      }
      const latest =
        (Date.parse(l.date_modified ?? '') || 0) > (Date.parse(hit.date_modified ?? '') || 0)
          ? l.date_modified
          : hit.date_modified;
      const src = sourceOf(l);
      hit.sources = [...hit.sources, src].sort((a, b) => rank(a.provider) - rank(b.provider));
      hit.downloads = (hit.downloads || 0) + (l.downloads || 0);
      if (rank(l.provider) < rank(hit.provider)) {
        // the better platform leads: its id, text and versions, keeping what the other had
        const keep = { icon: hit.icon_url, mod: hit.date_modified };
        Object.assign(hit, { ...l, downloads: hit.downloads, sources: hit.sources });
        hit.icon_url = hit.icon_url || keep.icon;
        hit.date_modified = hit.date_modified || keep.mod;
      } else {
        hit.icon_url = hit.icon_url || l.icon_url;
        hit.date_modified = hit.date_modified || l.date_modified;
        if (!hit.versions?.length && l.versions?.length) hit.versions = l.versions;
      }
      hit.date_modified = latest || hit.date_modified;
    }
  return out;
}

export const PLATFORM: Record<string, string> = {
  modrinth: 'Modrinth',
  hangar: 'Hangar',
  curseforge: 'CurseForge',
  ftb: 'FTB',
  atlauncher: 'ATLauncher',
  spigot: 'SpigotMC',
};

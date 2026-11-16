// Installed content (design system Content): the extension's installed view (manifest items + unknown files,
// GET S/h0rizon/market/installed [Verified: extension src/routes/engine.rs `installed`, service.rs `item_json`]),
// jars turned off in `<dir>/.disabled/`, and plugin load status read from the boot log.

export type Category = 'plugin' | 'mod' | 'datapack' | 'resourcepack';

/** One manifest item as the extension returns it. */
export interface InstalledItem {
  category: string;
  provider: string;
  project_id: string;
  version_id: string;
  version_number: string;
  /** relative to the target (game) root, e.g. `plugins/LuckPerms-5.4.141.jar` */
  path: string;
  size: number;
  origin: string;
  pinned?: boolean;
  installed_at: string;
  required_by?: string[];
  title?: string | null;
  icon_url?: string | null;
  latest_version_number?: string | null;
  update?: boolean;
  flag?: { level: string; note?: string | null } | null;
}
export interface InstalledView {
  channel?: string;
  items: InstalledItem[];
  unknown: { path: string; size: number }[];
}

export interface Row {
  /** path relative to the game root, as it is now (a disabled jar's path is under `.disabled/`) */
  path: string;
  file: string;
  category: Category;
  name: string;
  version: string | null;
  source: 'Modrinth' | 'Hangar' | 'CurseForge' | 'SpigotMC' | 'Uploaded';
  size: number;
  enabled: boolean;
  item: InstalledItem | null;
  update: string | null;
}

export const SOURCE: Record<string, Row['source']> = {
  modrinth: 'Modrinth',
  hangar: 'Hangar',
  curseforge: 'CurseForge',
  spigot: 'SpigotMC',
  spigotmc: 'SpigotMC',
};

const base = (p: string) => p.split('/').pop() ?? p;
const dir = (p: string) => p.split('/').slice(0, -1).join('/');

/** A readable name from a jar file name: `LuckPerms-Bukkit-5.4.141.jar` → `LuckPerms-Bukkit`, version `5.4.141`. */
export function nameFromFile(file: string): { name: string; version: string | null } {
  const stem = file.replace(/\.(jar|zip)$/i, '');
  const m = /^(.*?)[-_ ]v?(\d+(?:\.\d+)+(?:[-+.][\w.+-]+)?)$/.exec(stem);
  if (m?.[1]) return { name: m[1], version: m[2] ?? null };
  return { name: stem, version: null };
}

function categoryOf(path: string, cat?: string): Category {
  if (cat === 'plugin' || cat === 'mod' || cat === 'datapack' || cat === 'resourcepack') return cat;
  if (path.startsWith('plugins/')) return 'plugin';
  if (path.startsWith('mods/')) return 'mod';
  return 'datapack';
}

/**
 * Rows for the table: manifest items and unknown files, plus jars found in `.disabled` folders (`disabled` lists
 * their paths relative to the game root, e.g. `plugins/.disabled/WorldEdit.jar`).
 */
export function contentRows(
  view: InstalledView | undefined,
  disabled: { path: string; size: number }[],
): Row[] {
  const rows: Row[] = [];
  const disabledByEnabledPath = new Map(disabled.map((d) => [`${dir(dir(d.path))}/${base(d.path)}`, d]));
  const seen = new Set<string>();
  for (const i of view?.items ?? []) {
    if (i.category === 'world' || i.category === 'modpack' || i.category === 'preset') continue;
    const off = disabledByEnabledPath.get(i.path);
    const f = nameFromFile(base(i.path));
    seen.add(i.path);
    rows.push({
      path: off ? off.path : i.path,
      file: base(i.path),
      category: categoryOf(i.path, i.category),
      name: i.title || f.name,
      version: i.version_number || f.version,
      source: SOURCE[i.provider] ?? 'Uploaded',
      size: i.size,
      enabled: !off,
      item: i,
      update: i.update && i.latest_version_number ? i.latest_version_number : null,
    });
  }
  for (const u of view?.unknown ?? []) {
    seen.add(u.path);
    const f = nameFromFile(base(u.path));
    rows.push({
      path: u.path,
      file: base(u.path),
      category: categoryOf(u.path),
      name: f.name,
      version: f.version,
      source: 'Uploaded',
      size: u.size,
      enabled: true,
      item: null,
      update: null,
    });
  }
  for (const d of disabled) {
    const enabledPath = `${dir(dir(d.path))}/${base(d.path)}`;
    if (seen.has(enabledPath)) continue;
    const f = nameFromFile(base(d.path));
    rows.push({
      path: d.path,
      file: base(d.path),
      category: categoryOf(enabledPath),
      name: f.name,
      version: f.version,
      source: 'Uploaded',
      size: d.size,
      enabled: false,
      item: null,
      update: null,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Where a row's jar goes when it is turned on or off (`plugins/x.jar` ⇄ `plugins/.disabled/x.jar`). */
export function toggledPath(r: Row): string {
  return r.enabled ? `${dir(r.path)}/.disabled/${r.file}` : `${dir(dir(r.path))}/${r.file}`;
}

/* ---------------- boot log ---------------- */

export interface LoadState {
  loaded: boolean;
  errors: number;
  firstError: string | null;
  /** time of the first error line, as printed (HH:MM) */
  since: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const TIME = /^\[?(\d{2}:\d{2})(?::\d{2})?/;

/**
 * Plugin load status from Paper/Spigot console lines (plain text, colours stripped). Keys are normalised plugin names.
 * `Enabling X vY` → loaded; `Error occurred while enabling X`, `Could not load '…X….jar'` and ERROR lines tagged `[X]`
 * → errors.
 */
export function bootLog(lines: string[]): Map<string, LoadState> {
  const out = new Map<string, LoadState>();
  const get = (n: string) => {
    const k = norm(n);
    let s = out.get(k);
    if (!s) {
      s = { loaded: false, errors: 0, firstError: null, since: null };
      out.set(k, s);
    }
    return s;
  };
  const err = (n: string, line: string) => {
    const s = get(n);
    s.errors++;
    if (!s.firstError) {
      s.firstError = line.replace(/^\[[^\]]*\]\s*:?\s*/, '').slice(0, 160);
      s.since = TIME.exec(line)?.[1] ?? null;
    }
  };
  for (const line of lines) {
    let m = /Enabling (\S+) v\S+/.exec(line);
    if (m?.[1]) {
      get(m[1]).loaded = true;
      continue;
    }
    m = /Error occurred while enabling (\S+)/.exec(line);
    if (m?.[1]) {
      const s = get(m[1]);
      s.loaded = false;
      err(m[1], line);
      continue;
    }
    m = /Could not load (?:plugin )?'(?:plugins\/)?([^']+?)\.jar'/.exec(line);
    if (m?.[1]) {
      err(nameFromFile(`${m[1]}.jar`).name, line);
      continue;
    }
    m = /\b(?:ERROR|SEVERE)\]?:?\s*\[([^\]]+)\]/.exec(line);
    if (m?.[1]) err(m[1], line);
  }
  return out;
}

/** The boot-log state for a row: matches the normalised name either way round (jar names add -Bukkit and so on). */
export function loadStateFor(r: Row, log: Map<string, LoadState>): LoadState | null {
  const keys = [norm(r.name), norm(nameFromFile(r.file).name)].filter((k) => k.length >= 3);
  for (const [k, v] of log) if (keys.some((x) => x === k || x.startsWith(k) || k.startsWith(x))) return v;
  return null;
}

/* ---------------- dependencies ---------------- */

/** "X is needed by A, B": from manifest `required_by` (project ids that pulled the item in). */
export function dependencies(rows: Row[]): { name: string; by: string[] }[] {
  const byProject = new Map(
    rows.filter((r) => r.item?.project_id).map((r) => [r.item?.project_id as string, r.name]),
  );
  return rows
    .filter((r) => r.item?.required_by?.length)
    .map((r) => ({ name: r.name, by: (r.item?.required_by ?? []).map((p) => byProject.get(p) ?? p) }))
    .filter((d) => d.by.length);
}

/** Rows that need `r` (its dependants), for the Remove dialog. */
export function dependants(r: Row, rows: Row[]): Row[] {
  const need = new Set(r.item?.required_by ?? []);
  return rows.filter((x) => x !== r && x.item && need.has(x.item.project_id));
}

/** A stable hue for a name (tile colour). */
export function hueOf(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

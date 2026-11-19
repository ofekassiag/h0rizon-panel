// World facts from level.dat (NBT) and the region files on disk, for the Worlds page (design system Worlds).
import type { Nbt, NbtDoc, Tag } from './nbt';

type C = { [k: string]: Nbt };
const obj = (v: Nbt | undefined): C =>
  v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) ? (v as C) : {};
const num = (v: Nbt | undefined): number | null =>
  typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : null;

export interface WorldInfo {
  name: string | null;
  seed: string | null;
  spawn: { x: number; z: number } | null;
  border: { size: number; x: number; z: number } | null;
  difficulty: string | null;
  gameMode: string | null;
  hardcore: boolean;
  version: string | null;
  lastPlayed: number | null;
  gameRules: Record<string, string>;
  /** level-type from the generator (flat, amplified, …) when it can be told */
  type: string | null;
}

const DIFF = ['Peaceful', 'Easy', 'Normal', 'Hard'];
const MODE = ['Survival', 'Creative', 'Adventure', 'Spectator'];

export function worldInfo(root: C): WorldInfo {
  const d = obj(root.Data);
  const wgs = obj(d.WorldGenSettings);
  const seedRaw = wgs.seed ?? d.RandomSeed;
  const ver = obj(d.Version);
  const gr = obj(d.GameRules);
  const sx = num(d.SpawnX);
  const sz = num(d.SpawnZ);
  const bs = num(d.BorderSize);
  const over = obj(obj(wgs.dimensions)['minecraft:overworld']);
  const gen = obj(over.generator);
  const genType = typeof gen.type === 'string' ? gen.type : null;
  const settings = typeof gen.settings === 'string' ? gen.settings : null;
  const type =
    genType === 'minecraft:flat'
      ? 'Superflat'
      : settings === 'minecraft:amplified'
        ? 'Amplified'
        : settings === 'minecraft:large_biomes'
          ? 'Large biomes'
          : genType
            ? 'Default'
            : typeof d.generatorName === 'string'
              ? cap(d.generatorName)
              : null;
  const diff = num(d.Difficulty);
  const mode = num(d.GameType);
  return {
    name: typeof d.LevelName === 'string' ? d.LevelName : null,
    seed: seedRaw === undefined ? null : String(seedRaw),
    spawn: sx !== null && sz !== null ? { x: sx, z: sz } : null,
    border: bs !== null ? { size: bs, x: num(d.BorderCenterX) ?? 0, z: num(d.BorderCenterZ) ?? 0 } : null,
    difficulty: diff !== null ? (DIFF[diff] ?? null) : null,
    gameMode: mode !== null ? (MODE[mode] ?? null) : null,
    hardcore: num(d.hardcore) === 1,
    version: typeof ver.Name === 'string' ? ver.Name : null,
    lastPlayed: num(d.LastPlayed),
    gameRules: Object.fromEntries(Object.entries(gr).map(([k, v]) => [k, String(v)])),
    type,
  };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Region coordinates from `r.<x>.<z>.mca` names (each region is 512×512 blocks). */
export function regionsOf(names: string[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const n of names) {
    const m = /^r\.(-?\d+)\.(-?\d+)\.mca$/.exec(n);
    if (m) out.push({ x: Number(m[1]), z: Number(m[2]) });
  }
  return out;
}

/** The world border in blocks; vanilla's default 59 999 968 means "no border set". */
export const hasBorder = (b: WorldInfo['border']) => !!b && b.size < 59_000_000;

/** Map frame (block bounds) that shows the border, every region and the spawn, as a square. */
export function mapFrame(
  regions: { x: number; z: number }[],
  border: WorldInfo['border'],
  spawn: WorldInfo['spawn'],
): { minX: number; minZ: number; size: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (const r of regions) {
    xs.push(r.x * 512, r.x * 512 + 512);
    zs.push(r.z * 512, r.z * 512 + 512);
  }
  if (border && hasBorder(border)) {
    xs.push(border.x - border.size / 2, border.x + border.size / 2);
    zs.push(border.z - border.size / 2, border.z + border.size / 2);
  }
  if (spawn) {
    xs.push(spawn.x - 256, spawn.x + 256);
    zs.push(spawn.z - 256, spawn.z + 256);
  }
  if (!xs.length) return { minX: -1024, minZ: -1024, size: 2048 };
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const size = Math.max(maxX - minX, maxZ - minZ) * 1.12;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  return { minX: cx - size / 2, minZ: cz - size / 2, size };
}

/** Friendly names for common game rules (Worlds preview), the rest show their id. */
export const RULES: Record<string, { name: string; note?: string }> = {
  keepInventory: { name: 'Keep inventory', note: 'players keep items when they die' },
  doDaylightCycle: { name: 'Day and night' },
  mobGriefing: { name: 'Mobs break blocks', note: 'creepers, endermen' },
  doFireTick: { name: 'Fire spreads' },
  doWeatherCycle: { name: 'Weather changes' },
  doMobSpawning: { name: 'Mobs spawn' },
  doInsomnia: { name: 'Phantoms', note: 'spawn when players skip sleep' },
  pvp: { name: 'Player vs player' },
  showDeathMessages: { name: 'Death messages' },
  announceAdvancements: { name: 'Announce advancements' },
  doImmediateRespawn: { name: 'Respawn straight away' },
  naturalRegeneration: { name: 'Health regenerates' },
};

/** Dimension folders for a world, vanilla and Bukkit/Paper layouts. */
export function dimensionDirs(
  level: string,
  topDirs: Set<string>,
): { overworld: string; nether: string; end: string } {
  return {
    overworld: level,
    nether: topDirs.has(`${level}_nether`) ? `${level}_nether/DIM-1` : `${level}/DIM-1`,
    end: topDirs.has(`${level}_the_end`) ? `${level}_the_end/DIM1` : `${level}/DIM1`,
  };
}

/* ---------------- where a world came from (`<world>/.h0/world.json`) ---------------- */

/** The marker H0rizon writes into a world folder it unpacked from an upload. Minecraft ignores unknown files. */
export const WORLD_MARKER_DIR = '.h0';
export const WORLD_MARKER = `${WORLD_MARKER_DIR}/world.json`;

export interface WorldMarker {
  /** the uploaded archive's file name, e.g. event_2025.zip */
  source: string;
  /** ISO time of the import */
  imported: string;
}

export function worldMarker(source: string, at: Date = new Date()): string {
  return `${JSON.stringify({ source: source.slice(0, 200), imported: at.toISOString() } satisfies WorldMarker, null, 2)}\n`;
}

/** The marker's contents, or null when missing or not ours. */
export function parseWorldMarker(text: string | null | undefined): WorldMarker | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Partial<WorldMarker>;
    if (typeof v.source !== 'string' || !v.source) return null;
    return { source: v.source.slice(0, 200), imported: typeof v.imported === 'string' ? v.imported : '' };
  } catch {
    return null;
  }
}

/** Folders that appeared after an unpack: names in `after` that weren't in `before`. */
export function newFolders(
  before: ReadonlySet<string>,
  after: readonly { name: string; directory: boolean }[],
) {
  return after
    .filter((e) => e.directory && !before.has(e.name) && !e.name.startsWith('.'))
    .map((e) => e.name);
}

/* ---------------- game rules while the server is stopped ---------------- */

export const RULE_ID = /^[A-Za-z_][A-Za-z0-9_:]{0,63}$/;
export const RULE_VALUE = /^(true|false|-?\d{1,10})$/;

/**
 * level.dat with game rules changed (`Data.GameRules`, the vanilla compound: string values up to 1.21.x). A rule
 * keeps the tag type it already has (a byte or int in a newer save is written as one); a rule not in the file yet
 * is added as a string. Only true/false and whole numbers are accepted. Throws when the file has no Data compound.
 * Only for a stopped server: a running one writes level.dat again from memory and would undo the change.
 */
export function withGameRules(doc: NbtDoc, changes: Record<string, string>): NbtDoc {
  const data = doc.root.get('Data');
  if (!data || data.t !== 10) throw new Error('level.dat has no Data compound.');
  let rules = data.v.get('GameRules');
  if (!rules || rules.t !== 10) {
    rules = { t: 10, v: new Map() };
    data.v.set('GameRules', rules);
  }
  const map = rules.v;
  for (const [k, raw] of Object.entries(changes)) {
    const v = raw.trim();
    if (!RULE_ID.test(k)) throw new Error(`Unknown game rule ${k}.`);
    if (!RULE_VALUE.test(v)) throw new Error(`${k} takes true, false or a whole number.`);
    const old = map.get(k);
    const bool = v === 'true' || v === 'false';
    let next: Tag;
    if (!old || old.t === 8) next = { t: 8, v };
    else if (old.t === 1) next = { t: 1, v: bool ? (v === 'true' ? 1 : 0) : Number(v) };
    else if (old.t === 3 && !bool) next = { t: 3, v: Number(v) };
    else throw new Error(`${k} can’t be set to ${v}.`);
    map.set(k, next);
  }
  return doc;
}

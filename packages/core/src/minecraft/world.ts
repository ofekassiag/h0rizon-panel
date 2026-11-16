// World facts from level.dat (NBT) and the region files on disk, for the Worlds page (design system Worlds).
import type { Nbt } from './nbt';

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

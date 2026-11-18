// Admin preset maker, "from scratch" (round 4, owner answer 3): an admin picks software, a Minecraft version, a few
// marketplace projects and some server.properties, and this builds the `h0preset/1` manifest the extension checks
// [Verified: extension src/market/presets/manifest.rs: software one of paper, purpur, vanilla, fabric; plugins only on
// paper/purpur, mods only on fabric, datapacks and resource packs anywhere; components pin a concrete version id;
// some properties (ports, rcon, online-mode, management) are refused].
import type { CategoryId } from './marketCatalog';
import type { Manifest, ManifestComponent } from './marketPresets';
import type { Version } from './modrinth';

export type ScratchSoftware = 'paper' | 'purpur' | 'fabric' | 'vanilla';
export const SCRATCH_SOFTWARE: { id: ScratchSoftware; label: string; sub: string }[] = [
  { id: 'paper', label: 'Paper', sub: 'Plugins, fast' },
  { id: 'purpur', label: 'Purpur', sub: 'Paper with more options' },
  { id: 'fabric', label: 'Fabric', sub: 'Mods' },
  { id: 'vanilla', label: 'Vanilla', sub: 'Data packs only' },
];

/** What can be added to a preset for this software, first = the main kind. */
export function addableKinds(sw: ScratchSoftware): CategoryId[] {
  if (sw === 'fabric') return ['mod', 'datapack'];
  if (sw === 'vanilla') return ['datapack'];
  return ['plugin', 'datapack'];
}

/** Loader names a version must list to run here. */
export function loadersFor(sw: ScratchSoftware, kind: CategoryId): string[] {
  if (kind === 'datapack') return ['datapack'];
  if (kind === 'mod') return ['fabric'];
  return sw === 'purpur' ? ['purpur', 'paper', 'spigot', 'bukkit'] : ['paper', 'spigot', 'bukkit'];
}

/** The newest release (else beta, else any) that runs on this version and loader. */
export function pickVersion<V extends Version>(versions: V[], mc: string, loaders: string[]): V | null {
  const fits = versions.filter(
    (v) => v.game_versions.includes(mc) && (!v.loaders.length || v.loaders.some((l) => loaders.includes(l))),
  );
  const by = (t: string) => fits.filter((v) => (v.version_type ?? 'release') === t);
  const newest = (l: V[]) =>
    [...l].sort((a, b) => (b.date_published ?? '').localeCompare(a.date_published ?? ''))[0] ?? null;
  return newest(by('release')) ?? newest(by('beta')) ?? newest(fits);
}

/** server.properties an admin can set here (all accepted by the extension). */
export const SCRATCH_PROPERTIES: {
  key: string;
  label: string;
  options?: { value: string; label: string }[];
  def: string;
}[] = [
  {
    key: 'gamemode',
    label: 'Game mode',
    def: 'survival',
    options: [
      { value: 'survival', label: 'Survival' },
      { value: 'creative', label: 'Creative' },
      { value: 'adventure', label: 'Adventure' },
    ],
  },
  {
    key: 'difficulty',
    label: 'Difficulty',
    def: 'normal',
    options: [
      { value: 'peaceful', label: 'Peaceful' },
      { value: 'easy', label: 'Easy' },
      { value: 'normal', label: 'Normal' },
      { value: 'hard', label: 'Hard' },
    ],
  },
  {
    key: 'pvp',
    label: 'Players can fight',
    def: 'true',
    options: [
      { value: 'true', label: 'Yes' },
      { value: 'false', label: 'No' },
    ],
  },
  { key: 'max-players', label: 'Most players', def: '20' },
  { key: 'motd', label: 'Message in the server list', def: '' },
];

export interface ScratchPick {
  kind: CategoryId;
  provider: string;
  project: string;
  version: string;
  title: string;
  icon_url?: string | null;
}

const compId = (title: string, taken: Set<string>) => {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'item';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
};

/** The manifest for a preset made from scratch. Properties left at their default or empty are left out. */
export function scratchManifest(p: {
  name: string;
  version: string;
  software: ScratchSoftware;
  mc: string;
  java?: number | null;
  picks: ScratchPick[];
  properties: Record<string, string>;
}): Manifest {
  const taken = new Set<string>();
  const components: ManifestComponent[] = p.picks.map((x) => ({
    id: compId(x.title, taken),
    category: x.kind,
    provider: x.provider,
    project: x.project,
    version: x.version,
    required: true,
    title: x.title,
    icon_url: x.icon_url ?? null,
  }));
  const properties: Record<string, string> = {};
  for (const d of SCRATCH_PROPERTIES) {
    const v = (p.properties[d.key] ?? '').trim();
    if (v && v !== d.def) properties[d.key] = v;
  }
  return {
    schema: 'h0preset/1',
    name: p.name.trim(),
    version: p.version.trim(),
    game: 'minecraft-java',
    software: { id: p.software, version: p.mc },
    ...(p.java ? { java: { min: p.java } } : {}),
    ...(Object.keys(properties).length ? { properties } : {}),
    components,
    files: [],
    world: null,
  };
}

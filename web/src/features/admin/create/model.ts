// The Create-server wizard's software choice (the software step edits this one value) and the live lists
// it picks from: MCJars types, versions and builds, marketplace presets, and the owner's other servers for a proxy.
// The views read the lists through `useSw()`; the wizard fills them with `useSwLists()`.
import type { SoftwareKind } from '@h0/core/instances';
import type { PresetCard } from '@h0/core/marketPresets';
import type { PackGuess } from '@h0/core/packZip';
import { createContext, useContext } from 'react';
import type { Modpack } from '@/features/instances/modpack';

export type SwType = SoftwareKind;
/** How the first instance starts: a software from MCJars, a Modrinth modpack, or a marketplace preset. */
export type SwStart = 'software' | 'modpack' | 'preset';

export interface SwTile {
  /** MCJars slug (paper, velocity); `typeIdOf(id)` is the MCJars type */
  id: string;
  type: SwType;
  name: string;
  line: string;
  takes: string;
  tag?: string;
  eol?: boolean;
}
/** The tiles the wizard offers, in order; only those MCJars lists are shown. */
export const TILES: SwTile[] = [
  {
    id: 'paper',
    type: 'plugins',
    name: 'Paper',
    line: 'Fast, runs Bukkit and Spigot plugins',
    takes: 'Most plugins',
    tag: 'Recommended',
  },
  {
    id: 'purpur',
    type: 'plugins',
    name: 'Purpur',
    line: 'Paper plus extra gameplay settings',
    takes: 'Paper plugins',
  },
  {
    id: 'folia',
    type: 'plugins',
    name: 'Folia',
    line: 'Splits the world across CPU cores',
    takes: 'Few plugins',
  },
  {
    id: 'spigot',
    type: 'plugins',
    name: 'Spigot',
    line: 'The original, slower than Paper',
    takes: 'Bukkit plugins',
  },
  {
    id: 'fabric',
    type: 'modded',
    name: 'Fabric',
    line: 'Light and fast, updates first',
    takes: 'Fabric mods',
  },
  {
    id: 'neoforge',
    type: 'modded',
    name: 'NeoForge',
    line: 'Big modpacks on 1.20.2+',
    takes: 'NeoForge mods',
  },
  { id: 'forge', type: 'modded', name: 'Forge', line: 'Older modpacks', takes: 'Forge mods' },
  { id: 'quilt', type: 'modded', name: 'Quilt', line: 'Fabric-compatible fork', takes: 'Most Fabric mods' },
  {
    id: 'vanilla',
    type: 'vanilla',
    name: 'Vanilla',
    line: 'Mojang’s own server jar. Nothing to configure; datapacks still work.',
    takes: 'Datapacks',
    tag: 'Official',
  },
  {
    id: 'velocity',
    type: 'proxy',
    name: 'Velocity',
    line: 'Fast and secure. Paper’s own proxy.',
    takes: 'Velocity plugins',
    tag: 'Recommended',
  },
  { id: 'bungeecord', type: 'proxy', name: 'BungeeCord', line: 'The old standard', takes: 'Bungee plugins' },
  {
    id: 'waterfall',
    type: 'proxy',
    name: 'Waterfall',
    line: 'No longer updated',
    takes: 'Bungee plugins',
    eol: true,
  },
];
export const SW_TYPES: { id: SwType; name: string; line: string }[] = [
  { id: 'plugins', name: 'Plugins', line: 'Paper, Purpur, Folia, Spigot' },
  { id: 'modded', name: 'Modded', line: 'Fabric, NeoForge, Forge, Quilt' },
  { id: 'vanilla', name: 'Vanilla', line: 'Mojang’s own server' },
  { id: 'proxy', name: 'Proxy', line: 'Velocity, BungeeCord' },
];

export interface Ver {
  id: string;
  date: string;
  note?: string;
  experimental?: boolean;
  kind?: string;
  java?: number | null;
}
export interface Build {
  /** MCJars build id */
  id: number;
  /** what the views show and store in `Sw.build` */
  label: string;
}
export interface NetServer {
  /** server uuid */
  id: string;
  name: string;
  software: string;
  up: boolean;
  /** host:port the proxy connects to */
  address: string;
  startup: string | null;
  egg: string;
}
export interface PresetRow {
  id: string;
  slug: string;
  name: string;
  by: string;
  software: string;
  version: string;
  summary: string;
}

export interface Sw {
  start: SwStart;
  type: SwType;
  tile: string;
  channel: 'releases' | 'snapshots';
  version: string;
  /** a `Build.label` of the chosen version ('' until the builds load) */
  build: string;
  /** the chosen preset's id when start is 'preset' */
  modpack: string;
  /** the chosen modpack, resolved to its loader and Minecraft version, when start is 'modpack' */
  pack: Modpack | null;
  /** a modpack zip the owner uploads instead (Technic, or any pack's server files), when start is 'modpack' */
  upload: PackUpload | null;
  forwarding: 'modern' | 'legacy';
  /** server uuids the proxy connects, in order: the first is where players land */
  connect: string[];
  /** server uuids drawn in the network (connected or not) */
  shown: string[];
  /** host:port of servers outside this panel */
  outside: string[];
}
/** The uploaded zip, the software it runs on (guessed from its names, the owner can change it) and the guess. */
export interface PackUpload {
  file: File;
  software: string;
  version: string;
  guess: PackGuess;
}
/** Exports name their mods instead of holding them: unpacked, they make a server without its mods. */
export const uploadBlocked = (u: PackUpload) =>
  u.guess.kind === 'curseforge-export' || u.guess.kind === 'modrinth-export';
export type SwSet = (p: Partial<Sw>) => void;
export interface SoftwareProps {
  sw: Sw;
  set: SwSet;
  name: string;
}

export interface SwLists {
  SW_TILES: SwTile[];
  /** releases of the chosen software (for a proxy: its own versions) */
  RELEASES: Ver[];
  SNAPSHOTS: Ver[];
  /** builds of the chosen version (for modded software: loader builds) */
  BUILDS: string[];
  builds: Build[];
  PRESETS: PresetRow[];
  presetCards: PresetCard[];
  NETWORK: NetServer[];
  loading: { versions: boolean; builds: boolean; presets: boolean; network: boolean };
}
export const emptyLists = (): SwLists => ({
  SW_TILES: TILES,
  RELEASES: [],
  SNAPSHOTS: [],
  BUILDS: [],
  builds: [],
  PRESETS: [],
  presetCards: [],
  NETWORK: [],
  loading: { versions: false, builds: false, presets: false, network: false },
});
export const SwCtx = createContext<SwLists>(emptyLists());
export const useSw = () => useContext(SwCtx);

export const defaultSw = (): Sw => ({
  start: 'software',
  type: 'plugins',
  tile: 'paper',
  channel: 'releases',
  version: '',
  build: '',
  modpack: '',
  pack: null,
  upload: null,
  forwarding: 'modern',
  connect: [],
  shown: [],
  outside: [],
});

export const versionsFor = (sw: Sw, L: SwLists) =>
  sw.type === 'proxy' || sw.channel === 'releases' ? L.RELEASES : L.SNAPSHOTS;

/** Switching type: its first software; the newest release and build follow once they load. */
export const pickType = (type: SwType, L: SwLists): Partial<Sw> => {
  const first = L.SW_TILES.find((x) => x.type === type) ?? TILES.find((x) => x.type === type)!;
  return {
    start: 'software',
    type,
    tile: first.id,
    channel: 'releases',
    version: '',
    build: '',
    forwarding: first.id === 'velocity' ? 'modern' : 'legacy',
  };
};
export const pickTile = (id: string, L: SwLists): Partial<Sw> => {
  const t = L.SW_TILES.find((x) => x.id === id) ?? TILES.find((x) => x.id === id)!;
  return {
    start: 'software',
    type: t.type,
    tile: id,
    version: '',
    build: '',
    forwarding: id === 'velocity' ? 'modern' : 'legacy',
  };
};

export const swLabel = (s: Sw, L: SwLists) => {
  if (s.start === 'modpack')
    return s.pack ? `${s.pack.title} (modpack)` : s.upload ? `${s.upload.file.name} (upload)` : 'Modpack';
  if (s.start === 'preset') return `${L.PRESETS.find((x) => x.id === s.modpack)?.name ?? 'Preset'} (preset)`;
  const t = L.SW_TILES.find((x) => x.id === s.tile) ?? TILES.find((x) => x.id === s.tile);
  return `${t?.name ?? ''} ${s.version}`.trim();
};

export const swValid = (sw: Sw, L: SwLists) =>
  sw.start === 'software'
    ? !!sw.version &&
      L.RELEASES.concat(L.SNAPSHOTS).some((v) => v.id === sw.version) &&
      (sw.type !== 'proxy' ||
        sw.connect.filter((id) => L.NETWORK.some((n) => n.id === id)).length + sw.outside.length > 0)
    : sw.start === 'modpack'
      ? !!sw.pack || (!!sw.upload && !!sw.upload.software && !!sw.upload.version && !uploadBlocked(sw.upload))
      : L.PRESETS.some((p) => p.id === sw.modpack);

/** What a type lets the server run: [label, yes | warn | no]. */
export const CAPS: Record<SwType, [string, 'yes' | 'warn' | 'no'][]> = {
  plugins: [
    ['Plugins', 'yes'],
    ['Datapacks', 'yes'],
    ['Resource packs', 'yes'],
    ['Bedrock players, with Geyser', 'warn'],
    ['Mods', 'no'],
  ],
  modded: [
    ['Mods', 'yes'],
    ['Datapacks', 'yes'],
    ['Resource packs', 'yes'],
    ['Players need the same mods', 'warn'],
    ['Plugins', 'no'],
  ],
  vanilla: [
    ['Datapacks', 'yes'],
    ['Resource packs', 'yes'],
    ['Plugins', 'no'],
    ['Mods', 'no'],
  ],
  proxy: [
    ['Proxy plugins', 'yes'],
    ['One address for every server', 'yes'],
    ['Servers behind it need forwarding', 'warn'],
    ['Worlds', 'no'],
  ],
};

/** What the panel does on Create for a proxy (proxyWiring.ts). Firewall rules are not part of it (owner, 2026-11-22). */
export const autoSetup = (sw: Sw): [string, string][] => {
  const vel = sw.tile === 'velocity';
  const modern = vel && sw.forwarding === 'modern';
  return [
    [
      'A forwarding secret, shared with each server',
      vel
        ? 'Written to forwarding.secret and each server’s config'
        : 'BungeeCord trusts the servers it lists',
    ],
    [
      modern ? 'Velocity forwarding turned on in each server' : 'BungeeCord mode turned on in each server',
      `${modern ? 'paper-global.yml' : 'spigot.yml'} and online-mode off, then running ones restart one by one`,
    ],
    [
      vel ? 'Servers listed in velocity.toml, lobby first' : 'Servers listed in config.yml, lobby first',
      'Change them later in the proxy’s files',
    ],
  ];
};

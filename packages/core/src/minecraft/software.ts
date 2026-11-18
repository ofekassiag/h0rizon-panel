/**
 * Which server software a Minecraft server really runs. The egg name is often wrong (a "Paper" egg running
 * `fabric-server.jar`), so the strongest evidence wins:
 *   1. the H0rizon instance metadata (written when the instance was installed),
 *   2. what the server printed while booting (console),
 *   3. the version string it answers pings with (extension status),
 *   4. the jar file name,
 *   5. the egg name.
 */
export type SoftwareId =
  | 'paper'
  | 'purpur'
  | 'folia'
  | 'pufferfish'
  | 'spigot'
  | 'bukkit'
  | 'fabric'
  | 'quilt'
  | 'forge'
  | 'neoforge'
  | 'vanilla'
  | 'velocity'
  | 'bungeecord'
  | 'waterfall'
  | 'sponge'
  | 'mohist'
  | 'arclight';

export const SOFTWARE_NAME: Record<SoftwareId, string> = {
  paper: 'Paper',
  purpur: 'Purpur',
  folia: 'Folia',
  pufferfish: 'Pufferfish',
  spigot: 'Spigot',
  bukkit: 'CraftBukkit',
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
  vanilla: 'Vanilla',
  velocity: 'Velocity',
  bungeecord: 'BungeeCord',
  waterfall: 'Waterfall',
  sponge: 'Sponge',
  mohist: 'Mohist',
  arclight: 'Arclight',
};

/** What the software adds: plugins (Bukkit API), mods, or proxy plugins. */
export const SOFTWARE_KIND: Record<SoftwareId, 'plugins' | 'mods' | 'proxy' | 'vanilla' | 'hybrid'> = {
  paper: 'plugins',
  purpur: 'plugins',
  folia: 'plugins',
  pufferfish: 'plugins',
  spigot: 'plugins',
  bukkit: 'plugins',
  fabric: 'mods',
  quilt: 'mods',
  forge: 'mods',
  neoforge: 'mods',
  vanilla: 'vanilla',
  velocity: 'proxy',
  bungeecord: 'proxy',
  waterfall: 'proxy',
  sponge: 'plugins',
  mohist: 'hybrid',
  arclight: 'hybrid',
};

/**
 * What users see instead of an egg's name (plan §1.6: never the word "egg" outside admin pages). The H0rizon egg runs
 * any Minecraft software, so it reads "Minecraft"; other eggs keep their name without an "egg" word.
 */
export function serverTypeLabel(eggName: string | null | undefined): string {
  if (!eggName) return 'Server';
  if (/h0rizon/i.test(eggName)) return 'Minecraft';
  return eggName.replace(/\s*\begg\b\s*/gi, ' ').trim() || 'Server';
}

export type Evidence = 'instance' | 'console' | 'ping' | 'jar' | 'egg';
export const EVIDENCE_LABEL: Record<Evidence, string> = {
  instance: 'from the instance',
  console: 'from the server log',
  ping: 'from the server status',
  jar: 'from the jar name',
  egg: 'from the server type',
};

export interface Detected {
  id: SoftwareId | null;
  /** display name; the raw name when it isn't one we know */
  name: string;
  /** Minecraft version (e.g. 1.21.4) */
  mc: string | null;
  /** loader/build version (Fabric Loader 0.16.9, Paper build 232) */
  build: string | null;
  from: Evidence;
}

/** Order matters: forks before their parents (Purpur prints "Paper" lines too, NeoForge mentions Forge). */
const NAMES: [SoftwareId, RegExp][] = [
  ['mohist', /\bmohist/i],
  ['arclight', /\barclight/i],
  ['neoforge', /\bneo-?forge/i],
  ['quilt', /\bquilt/i],
  ['fabric', /\bfabric/i],
  ['forge', /\bforge\b|\bfml\b|minecraftforge/i],
  ['folia', /\bfolia/i],
  ['purpur', /\bpurpur/i],
  ['pufferfish', /\bpufferfish/i],
  ['paper', /\bpaper(mc|spigot)?\b|paper-\d|\bpaper\.jar/i],
  ['spigot', /\bspigot/i],
  ['bukkit', /craftbukkit/i],
  ['velocity', /\bvelocity/i],
  ['waterfall', /\bwaterfall/i],
  ['bungeecord', /\bbungee(cord)?/i],
  ['sponge', /\bsponge/i],
  ['vanilla', /\bvanilla\b|minecraft_server|^server\.jar$/i],
];

const nameOf = (text: string): SoftwareId | null => NAMES.find(([, re]) => re.test(text))?.[0] ?? null;
const MC = /\b(1\.\d{1,2}(?:\.\d{1,2})?(?:-(?:pre|rc)\d+)?|2\d\w\d{2}[a-z])\b/;

/** Software and versions from the server's boot output (plain text lines, oldest first). */
export function fromConsole(lines: readonly string[]): Omit<Detected, 'from'> | null {
  let id: SoftwareId | null = null;
  let mc: string | null = null;
  let build: string | null = null;
  for (const l of lines) {
    let m = /Starting minecraft server version (\S+)/i.exec(l);
    if (m) mc = m[1] ?? mc;
    m = /This server is running (\w+) version (?:git-\w+-)?(\S+)/i.exec(l);
    if (m) {
      id = nameOf(m[1] ?? '') ?? id;
      const v = m[2] ?? '';
      const mm = MC.exec(v);
      if (mm) mc = mm[1] ?? mc;
      const b = /-(\d+)(?:-|\b)/.exec(v.replace(mm?.[1] ?? '', ''));
      if (b) build = b[1] ?? build;
      continue;
    }
    m = /Loading Minecraft (\S+) with Fabric Loader (\S+)/i.exec(l);
    if (m) {
      id = 'fabric';
      mc = m[1] ?? mc;
      build = `Loader ${m[2]}`;
      continue;
    }
    m = /Loading Minecraft (\S+) with Quilt Loader (\S+)/i.exec(l);
    if (m) {
      id = 'quilt';
      mc = m[1] ?? mc;
      build = `Loader ${m[2]}`;
      continue;
    }
    m = /NeoForge(?: version)?[: ]+(\d[\w.-]*)/i.exec(l);
    if (m && /neoforge/i.test(l)) {
      id = 'neoforge';
      build = m[1] ?? build;
      continue;
    }
    m = /(?:MinecraftForge|Forge Mod Loader|ModLauncher running|Forge) (?:v|version )?(\d[\w.-]*)/i.exec(l);
    if (m && /forge|modlauncher|fml/i.test(l) && id !== 'neoforge') {
      id = 'forge';
      build = build ?? m[1] ?? null;
      continue;
    }
    m = /Booting up Velocity (\S+)/i.exec(l);
    if (m) {
      id = 'velocity';
      build = m[1] ?? build;
      continue;
    }
    if (/Enabled (Waterfall|BungeeCord) version/i.test(l)) id = nameOf(l) ?? id;
  }
  if (!id && !mc) return null;
  if (!id && mc) id = 'vanilla';
  return { id, name: id ? SOFTWARE_NAME[id] : 'Unknown', mc, build };
}

/** "Paper 1.21.4", "Velocity 3.4.0 (git-…)", "1.21.4" → software and version. */
export function fromPing(version: string | null | undefined): Omit<Detected, 'from'> | null {
  if (!version) return null;
  const id = nameOf(version);
  const mc = MC.exec(version)?.[1] ?? null;
  if (!id && !mc) return null;
  return { id, name: id ? SOFTWARE_NAME[id] : 'Minecraft', mc, build: null };
}

/** `paper-1.21.4-232.jar`, `fabric-server-mc.1.21.4-loader.0.16.9-launcher.1.0.1.jar`, `forge-1.20.1-47.2.0.jar`. */
export function fromJar(jar: string | null | undefined): Omit<Detected, 'from'> | null {
  if (!jar) return null;
  const id = nameOf(jar);
  if (!id) return null;
  // not inside another number (`neoforge-21.1.77` is not Minecraft 1.1.77)
  const mc = /(?:^|[^\d.])(?:mc\.)?(1\.\d{1,2}(?:\.\d{1,2})?)(?![\d])/.exec(jar)?.[1] ?? null;
  const loader = /loader\.(\d[\w.]*?)(?:-|\.jar)/.exec(jar)?.[1];
  const build = loader ? `Loader ${loader}` : (/-(\d{2,5})\.jar$/.exec(jar)?.[1] ?? null);
  return { id, name: SOFTWARE_NAME[id], mc, build };
}

export function detectSoftware(input: {
  instance?: { software: string; version: string; build?: string } | null;
  consoleLines?: readonly string[];
  pingVersion?: string | null;
  jar?: string | null;
  eggName?: string | null;
}): Detected {
  if (input.instance) {
    const id = nameOf(input.instance.software);
    return {
      id,
      name: id ? SOFTWARE_NAME[id] : input.instance.software,
      mc: input.instance.version || null,
      build: input.instance.build ?? null,
      from: 'instance',
    };
  }
  const con = input.consoleLines?.length ? fromConsole(input.consoleLines) : null;
  const ping = fromPing(input.pingVersion);
  const jar = fromJar(input.jar);
  // fill gaps from weaker evidence that agrees (or doesn't know the software)
  const merge = (base: Omit<Detected, 'from'>, from: Evidence): Detected => {
    const agree = (o: Omit<Detected, 'from'> | null) => o && (!o.id || o.id === base.id);
    const others = [con, ping, jar].filter(agree) as Omit<Detected, 'from'>[];
    return {
      ...base,
      mc: base.mc ?? others.find((o) => o.mc)?.mc ?? null,
      build: base.build ?? others.find((o) => o.build)?.build ?? null,
      from,
    };
  };
  if (con?.id) return merge(con, 'console');
  if (ping?.id) return merge(ping, 'ping');
  if (jar?.id) return merge(jar, 'jar');
  const egg = input.eggName ? nameOf(input.eggName) : null;
  return merge(
    {
      id: egg,
      name: egg ? SOFTWARE_NAME[egg] : input.eggName ? serverTypeLabel(input.eggName) : 'Unknown',
      mc: con?.mc ?? ping?.mc ?? null,
      build: null,
    },
    'egg',
  );
}

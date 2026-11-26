// Real logos, bundled with the app under /logos (owner 2026-11-17: "use the actual logo of each app"). Software
// icons are MCJars' (shrunk to 96 px), source logos are Modrinth's and CurseForge's marks, Hangar's icon and the
// Spigot icon for SpigotMC, FTB's site icon, ATLauncher's site logo and Technic's GitHub avatar (technicpack.net answers
// this server with a Cloudflare challenge). Served from our own origin: no request to another site when a list draws.
const SOFTWARE = new Set([
  'arclight',
  'aspaper',
  'bungeecord',
  'canvas',
  'divinemc',
  'fabric',
  'folia',
  'forge',
  'leaf',
  'leaves',
  'legacy_fabric',
  'loohp_limbo',
  'magma',
  'mohist',
  'nanolimbo',
  'neoforge',
  'paper',
  'pluto',
  'pufferfish',
  'purpur',
  'quilt',
  'spigot',
  'sponge',
  'vanilla',
  'velocity',
  'velocity_ctd',
  'waterfall',
  'youer',
]);
/** loader tags and names that mean the same software */
const ALIAS: Record<string, string> = {
  bukkit: 'spigot',
  minecraft: 'vanilla',
  'velocity-ctd': 'velocity_ctd',
};

/** "/logos/paper.png" for a software id, loader tag or name ("Paper", "PAPER", "neoforge"), or null. */
export function softwareLogo(id: string | null | undefined): string | null {
  if (!id) return null;
  const k = id
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const key = ALIAS[k] ?? ALIAS[id.toLowerCase()] ?? k;
  return SOFTWARE.has(key) ? `/logos/${key}.png` : null;
}

const PLATFORM: Record<string, string> = {
  modrinth: '/logos/modrinth.svg',
  curseforge: '/logos/curseforge.svg',
  hangar: '/logos/hangar.png',
  spigot: '/logos/spigot.png',
  spigotmc: '/logos/spigot.png',
  ftb: '/logos/ftb.png',
  atlauncher: '/logos/atlauncher.svg',
  technic: '/logos/technic.png',
};

/** Logo of a marketplace source (modrinth, hangar, spigot, curseforge, ftb, atlauncher, technic), or null. */
export function platformLogo(p: string | null | undefined): string | null {
  return p ? (PLATFORM[p.toLowerCase()] ?? null) : null;
}

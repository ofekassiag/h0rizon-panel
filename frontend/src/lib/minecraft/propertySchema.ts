/**
 * Known server.properties keys (Minecraft Java 1.21.x, as present in the live file on 2026-11-09).
 * Only keys present in the file are shown; anything not listed here appears under "Advanced" as raw text.
 * Ranges follow the vanilla server's accepted values (minecraft.wiki "Server.properties").
 */
export type PropType =
  | { t: 'bool' }
  | { t: 'int'; min: number; max: number }
  | { t: 'text'; max?: number; secret?: boolean }
  | { t: 'enum'; options: string[] };

export interface PropDef {
  key: string;
  label: string;
  group: 'General' | 'World' | 'Players & access' | 'Network' | 'Performance';
  type: PropType;
  help?: string;
  /** Owned by the panel (allocation / egg), editing has no effect or breaks the server. */
  managed?: string;
}

const B = { t: 'bool' } as const;
const int = (min: number, max: number) => ({ t: 'int', min, max }) as const;
const txt = (max?: number) => ({ t: 'text', max }) as const;
const secret = { t: 'text', secret: true } as const;
const en = (...options: string[]) => ({ t: 'enum', options }) as const;

export const PROPERTY_DEFS: PropDef[] = [
  {
    key: 'motd',
    label: 'Message of the day',
    group: 'General',
    type: txt(59),
    help: 'Shown in the multiplayer server list. § colour codes allowed.',
  },
  {
    key: 'gamemode',
    label: 'Game mode',
    group: 'General',
    type: en('survival', 'creative', 'adventure', 'spectator'),
  },
  {
    key: 'force-gamemode',
    label: 'Force game mode',
    group: 'General',
    type: B,
    help: 'Reset players to the default game mode when they join.',
  },
  {
    key: 'difficulty',
    label: 'Difficulty',
    group: 'General',
    type: en('peaceful', 'easy', 'normal', 'hard'),
  },
  { key: 'hardcore', label: 'Hardcore', group: 'General', type: B, help: 'Players are banned on death.' },
  { key: 'pvp', label: 'PvP', group: 'General', type: B },
  {
    key: 'allow-flight',
    label: 'Allow flight',
    group: 'General',
    type: B,
    help: 'Required for some mods/plugins; otherwise players get kicked for flying.',
  },
  { key: 'max-players', label: 'Max players', group: 'General', type: int(1, 10000) },

  {
    key: 'level-name',
    label: 'World folder',
    group: 'World',
    type: txt(),
    help: 'Changing this loads (or creates) a different world.',
  },
  {
    key: 'level-seed',
    label: 'Seed',
    group: 'World',
    type: txt(),
    help: 'Only used when a new world is generated.',
  },
  {
    key: 'level-type',
    label: 'World type',
    group: 'World',
    type: en(
      'minecraft:normal',
      'minecraft:flat',
      'minecraft:large_biomes',
      'minecraft:amplified',
      'minecraft:single_biome_surface',
    ),
  },
  { key: 'generate-structures', label: 'Generate structures', group: 'World', type: B },
  { key: 'allow-nether', label: 'Allow Nether', group: 'World', type: B },
  {
    key: 'spawn-protection',
    label: 'Spawn protection radius',
    group: 'World',
    type: int(0, 29999984),
    help: '0 disables. Ops ignore it.',
  },
  { key: 'max-world-size', label: 'Max world radius', group: 'World', type: int(1, 29999984) },
  {
    key: 'view-distance',
    label: 'View distance',
    group: 'World',
    type: int(3, 32),
    help: 'Chunks sent to clients. Higher = more RAM/CPU.',
  },
  {
    key: 'simulation-distance',
    label: 'Simulation distance',
    group: 'World',
    type: int(3, 32),
    help: 'Chunks that tick around players.',
  },

  {
    key: 'white-list',
    label: 'Whitelist',
    group: 'Players & access',
    type: B,
    help: 'Only whitelisted players can join.',
  },
  {
    key: 'enforce-whitelist',
    label: 'Enforce whitelist',
    group: 'Players & access',
    type: B,
    help: 'Kick non-whitelisted players when the whitelist reloads.',
  },
  {
    key: 'online-mode',
    label: 'Online mode',
    group: 'Players & access',
    type: B,
    help: 'Verify accounts with Mojang. Turn off only behind a proxy (Velocity/Bungee) that authenticates.',
  },
  { key: 'enforce-secure-profile', label: 'Require secure chat profile', group: 'Players & access', type: B },
  {
    key: 'op-permission-level',
    label: 'Operator level',
    group: 'Players & access',
    type: en('1', '2', '3', '4'),
  },
  {
    key: 'function-permission-level',
    label: 'Function permission level',
    group: 'Players & access',
    type: en('1', '2', '3', '4'),
  },
  {
    key: 'player-idle-timeout',
    label: 'Idle kick (minutes)',
    group: 'Players & access',
    type: int(0, 1000000),
    help: '0 disables.',
  },
  { key: 'enable-command-block', label: 'Command blocks', group: 'Players & access', type: B },
  { key: 'hide-online-players', label: 'Hide online players', group: 'Players & access', type: B },
  { key: 'prevent-proxy-connections', label: 'Block VPN/proxy logins', group: 'Players & access', type: B },
  { key: 'require-resource-pack', label: 'Require resource pack', group: 'Players & access', type: B },
  { key: 'resource-pack', label: 'Resource pack URL', group: 'Players & access', type: txt() },
  { key: 'resource-pack-sha1', label: 'Resource pack SHA-1', group: 'Players & access', type: txt(40) },
  { key: 'resource-pack-prompt', label: 'Resource pack prompt', group: 'Players & access', type: txt() },

  {
    key: 'server-port',
    label: 'Server port',
    group: 'Network',
    type: int(1, 65535),
    managed: 'Set from the server allocation by the panel on every start.',
  },
  {
    key: 'server-ip',
    label: 'Bind address',
    group: 'Network',
    type: txt(),
    managed: 'Set by the panel on start.',
  },
  { key: 'enable-status', label: 'Show in server list', group: 'Network', type: B },
  { key: 'enable-query', label: 'GameSpy query', group: 'Network', type: B },
  {
    key: 'query.port',
    label: 'Query port',
    group: 'Network',
    type: int(1, 65535),
    help: 'Needs its own allocation if different from the server port.',
  },
  {
    key: 'enable-rcon',
    label: 'RCON',
    group: 'Network',
    type: B,
    help: 'Remote console. Only enable with a strong password; it needs its own allocation.',
  },
  { key: 'rcon.port', label: 'RCON port', group: 'Network', type: int(1, 65535) },
  { key: 'rcon.password', label: 'RCON password', group: 'Network', type: secret },
  { key: 'accepts-transfers', label: 'Accept transfers', group: 'Network', type: B },
  {
    key: 'network-compression-threshold',
    label: 'Compression threshold',
    group: 'Network',
    type: int(-1, 65535),
    help: '-1 disables compression.',
  },
  {
    key: 'rate-limit',
    label: 'Packet rate limit',
    group: 'Network',
    type: int(0, 1000000),
    help: '0 disables.',
  },
  { key: 'management-server-secret', label: 'Management server secret', group: 'Network', type: secret },
  {
    key: 'management-server-tls-keystore-password',
    label: 'Management TLS keystore password',
    group: 'Network',
    type: secret,
  },

  {
    key: 'max-tick-time',
    label: 'Watchdog (ms)',
    group: 'Performance',
    type: int(-1, 2147483647),
    help: '-1 disables the watchdog.',
  },
  { key: 'sync-chunk-writes', label: 'Sync chunk writes', group: 'Performance', type: B },
  {
    key: 'entity-broadcast-range-percentage',
    label: 'Entity broadcast range %',
    group: 'Performance',
    type: int(10, 1000),
  },
  {
    key: 'pause-when-empty-seconds',
    label: 'Pause when empty (s)',
    group: 'Performance',
    type: int(-1, 2147483647),
    help: '-1 never pauses.',
  },
  { key: 'use-native-transport', label: 'Native transport (Linux)', group: 'Performance', type: B },
];

export const GROUPS: PropDef['group'][] = ['General', 'World', 'Players & access', 'Network', 'Performance'];
export const DEFS_BY_KEY = new Map(PROPERTY_DEFS.map((d) => [d.key, d]));

/** Keys whose values must never be shown in clear by default. */
export function isSecretKey(key: string): boolean {
  const ty = DEFS_BY_KEY.get(key)?.type;
  return (ty?.t === 'text' && ty.secret === true) || /password|secret|token/i.test(key);
}

export function validate(def: PropDef | undefined, value: string): string | null {
  if (!def) return null;
  const ty = def.type;
  if (ty.t === 'bool') return value === 'true' || value === 'false' ? null : 'Must be true or false.';
  if (ty.t === 'int') {
    if (!/^-?\d+$/.test(value.trim())) return 'Must be a whole number.';
    const n = Number(value);
    if (n < ty.min || n > ty.max) return `Must be between ${ty.min} and ${ty.max}.`;
    return null;
  }
  if (ty.t === 'enum') return ty.options.includes(value) ? null : `Must be one of: ${ty.options.join(', ')}.`;
  return null;
}

/** Non-blocking hints (e.g. MOTD longer than the server list shows). */
export function warning(def: PropDef | undefined, value: string): string | null {
  if (def?.type.t === 'text' && def.type.max && value.length > def.type.max)
    return `Longer than ${def.type.max} characters — may be cut off.`;
  return null;
}

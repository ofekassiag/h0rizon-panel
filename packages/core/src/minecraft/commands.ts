/**
 * Vanilla Java server commands (1.21), for console completion. Static on purpose: the console has no
 * way to ask the server for its command tree. Plugins add their own commands; those aren't listed.
 */
export const MC_COMMANDS: Record<string, string> = {
  advancement: 'grant|revoke <player> …',
  ban: '<player> [reason]',
  'ban-ip': '<ip|player> [reason]',
  banlist: '[ips|players]',
  bossbar: 'add|remove|list|set|get …',
  clear: '[player] [item] [count]',
  clone: '<from> <to> <destination>',
  damage: '<target> <amount> …',
  data: 'get|merge|modify|remove …',
  datapack: 'enable|disable|list …',
  defaultgamemode: '<mode>',
  deop: '<player>',
  difficulty: '[peaceful|easy|normal|hard]',
  effect: 'give|clear <target> …',
  enchant: '<target> <enchantment> [level]',
  execute: '… run <command>',
  experience: 'add|set|query <target> …',
  fill: '<from> <to> <block>',
  forceload: 'add|remove|query …',
  function: '<name>',
  gamemode: '<mode> [player]',
  gamerule: '<rule> [value]',
  give: '<player> <item> [count]',
  help: '[command]',
  item: 'replace|modify …',
  kick: '<player> [reason]',
  kill: '[target]',
  list: '[uuids]',
  locate: 'structure|biome|poi <id>',
  loot: 'give|insert|spawn|replace …',
  me: '<action>',
  msg: '<player> <message>',
  op: '<player>',
  pardon: '<player>',
  'pardon-ip': '<ip>',
  particle: '<name> [pos] …',
  perf: 'start|stop',
  place: 'feature|jigsaw|structure|template …',
  playsound: '<sound> <source> <player> …',
  recipe: 'give|take <player> <recipe|*>',
  reload: '(data packs)',
  'save-all': '[flush]',
  'save-off': '',
  'save-on': '',
  say: '<message>',
  schedule: 'function|clear …',
  scoreboard: 'objectives|players …',
  seed: '',
  setblock: '<pos> <block> [mode]',
  setidletimeout: '<minutes>',
  setworldspawn: '[pos] [angle]',
  spawnpoint: '[player] [pos]',
  spectate: '[target] [player]',
  spreadplayers: '<center> <spreadDistance> <maxRange> …',
  stop: '(saves and shuts down)',
  stopsound: '<player> [source] [sound]',
  summon: '<entity> [pos] [nbt]',
  tag: '<target> add|remove|list …',
  team: 'add|remove|join|leave|modify …',
  teleport: '<target> <destination>',
  tell: '<player> <message>',
  tellraw: '<player> <json>',
  tick: 'query|rate|freeze|step|sprint …',
  time: 'set|add|query …',
  title: '<player> title|subtitle|actionbar|clear …',
  tp: '<target> <destination>',
  transfer: '<host> [port] [players]',
  trigger: '<objective> [add|set <value>]',
  weather: 'clear|rain|thunder [duration]',
  whitelist: 'on|off|add|remove|list|reload',
  worldborder: 'set|add|center|get …',
  xp: 'add|set|query <target> …',
};

/** What each vanilla command does, in plain words (CommandInput `.sug .d`: "Set a player’s game mode"). */
export const MC_DESCRIPTIONS: Record<string, string> = {
  advancement: 'Give or take advancements',
  ban: 'Ban a player',
  'ban-ip': 'Ban an IP address',
  banlist: 'Show who is banned',
  bossbar: 'Manage boss bars',
  clear: 'Clear items from inventories',
  clone: 'Copy blocks to another place',
  damage: 'Damage an entity',
  data: 'Read or change entity and block data',
  datapack: 'Turn data packs on or off',
  defaultgamemode: 'Set the game mode for new players',
  deop: 'Take operator rights away',
  difficulty: 'Set the difficulty',
  effect: 'Give or clear status effects',
  enchant: 'Enchant a held item',
  execute: 'Run a command as or at someone',
  experience: 'Change experience',
  fill: 'Fill an area with blocks',
  forceload: 'Keep chunks loaded',
  function: 'Run a data pack function',
  gamemode: 'Set a player’s game mode',
  gamerule: 'Change a world rule',
  give: 'Give a player an item',
  help: 'List commands',
  item: 'Change items in slots',
  kick: 'Kick a player',
  kill: 'Kill entities',
  list: 'Show who is online',
  locate: 'Find the nearest structure or biome',
  loot: 'Drop or give loot',
  me: 'Send an action message',
  msg: 'Whisper to a player',
  op: 'Make a player an operator',
  pardon: 'Unban a player',
  'pardon-ip': 'Unban an IP address',
  particle: 'Show particles',
  perf: 'Record a performance profile',
  place: 'Place a feature or structure',
  playsound: 'Play a sound',
  recipe: 'Give or take recipes',
  reload: 'Reload data packs',
  'save-all': 'Save the world now',
  'save-off': 'Pause automatic saving',
  'save-on': 'Turn automatic saving back on',
  say: 'Send a message to everyone',
  schedule: 'Run a function later',
  scoreboard: 'Manage scoreboards',
  seed: 'Show the world seed',
  setblock: 'Place a block',
  setidletimeout: 'Kick players idle for too long',
  setworldspawn: 'Set the world spawn',
  spawnpoint: 'Set a player’s spawn point',
  spectate: 'Spectate an entity',
  spreadplayers: 'Spread players around an area',
  stop: 'Save and stop the server',
  stopsound: 'Stop sounds',
  summon: 'Summon an entity',
  tag: 'Tag entities',
  team: 'Manage teams',
  teleport: 'Teleport players or entities',
  tell: 'Whisper to a player',
  tellraw: 'Send a formatted message',
  tick: 'Control the game’s tick rate',
  time: 'Change the time of day',
  title: 'Show a title on screen',
  tp: 'Teleport players or entities',
  transfer: 'Send players to another server',
  trigger: 'Set a trigger objective',
  weather: 'Change the weather',
  whitelist: 'Manage the whitelist',
  worldborder: 'Change the world border',
  xp: 'Change experience',
};

/** Game servers (not proxies like Velocity/BungeeCord, whose commands differ). */
export function isMinecraftEgg(name: string | undefined): boolean {
  if (!name || /velocity|bungee|waterfall|proxy/i.test(name)) return false;
  return /minecraft|paper|purpur|spigot|bukkit|folia|fabric|forge|quilt|vanilla|sponge|mohist|arclight/i.test(
    name,
  );
}

/** Commands starting with what was typed (2+ characters, no space yet), at most `max`. */
export function completeCommand(typed: string, max = 8): { name: string; hint: string }[] {
  const t = typed.trim().toLowerCase().replace(/^\//, '');
  if (t.length < 2 || typed.includes(' ')) return [];
  return Object.entries(MC_COMMANDS)
    .filter(([n]) => n.startsWith(t) && n !== t)
    .slice(0, max)
    .map(([name, hint]) => ({ name, hint }));
}

export interface Suggestion {
  /** what Tab puts in the line */
  value: string;
  /** the typed prefix, highlighted */
  typed: string;
  /** what it does ("Set a player’s game mode"), or "From history" */
  hint: string;
  /** the arguments, for a tooltip */
  syntax?: string;
}

/**
 * Completions for the console line (CommandInput `.sug`): vanilla commands starting with the typed word, then earlier
 * commands from history that start with the whole line. History matches also work after a space.
 */
export function suggest(
  typed: string,
  history: readonly string[],
  minecraft: boolean,
  max = 6,
): Suggestion[] {
  const t = typed.replace(/^\//, '');
  if (t.trim().length < 2) return [];
  const out: Suggestion[] = minecraft
    ? completeCommand(t, max).map((c) => ({
        value: c.name,
        typed: t.trim(),
        hint: MC_DESCRIPTIONS[c.name] ?? c.hint,
        syntax: c.hint,
      }))
    : [];
  const lower = t.toLowerCase();
  for (const h of history) {
    if (out.length >= max) break;
    if (h.toLowerCase().startsWith(lower) && h.length > t.length && !out.some((o) => o.value === h))
      out.push({ value: h, typed: t, hint: 'From history' });
  }
  return out;
}

const NAMES: Record<string, string> = {
  player: 'a player name',
  target: 'a player or target',
  message: 'a message',
  mode: 'a game mode',
  rule: 'a rule name',
  item: 'an item',
  ip: 'an address',
  'ip|player': 'a player or address',
  minutes: 'a number of minutes',
};

/**
 * Why a vanilla command can't work as typed (a required argument is missing), or null. Only checks commands whose
 * syntax starts with required arguments (`<player>` …) plus `whitelist add|remove`; anything else is sent as typed.
 */
export function checkCommand(line: string): string | null {
  const parts = line.trim().replace(/^\//, '').split(/\s+/).filter(Boolean);
  const name = parts[0]?.toLowerCase();
  if (!name) return null;
  if (name === 'whitelist' && (parts[1] === 'add' || parts[1] === 'remove') && parts.length < 3)
    return 'Missing a player name';
  const hint = MC_COMMANDS[name];
  if (!hint?.startsWith('<')) return null;
  const required = [...hint.matchAll(/<([^>]+)>/g)]
    .filter((m) => m.index !== undefined && !/[[…]/.test(hint.slice(0, m.index)))
    .map((m) => m[1] ?? '');
  const missing = required[parts.length - 1];
  if (missing === undefined) return null;
  return `Missing ${NAMES[missing] ?? `the ${missing}`}`;
}

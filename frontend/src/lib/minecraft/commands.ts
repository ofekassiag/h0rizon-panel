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

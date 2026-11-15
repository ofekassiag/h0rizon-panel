import * as z from 'zod/mini';

/**
 * Vanilla player list files (Java Edition) and console commands.
 * Every value that goes into a console command is validated first — names by the Mojang username
 * rule, reasons stripped of control characters/newlines — so a player name can never inject a second command.
 */

export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
export const isValidName = (n: string) => NAME_RE.test(n);

// zod/mini (tree-shakable): same validation as before, a fraction of the bundle on the Players page
const uuid = z.optional(z.string());
export const whitelistSchema = z.array(z.looseObject({ uuid, name: z.string() }));
export const opsSchema = z.array(
  z.looseObject({
    uuid,
    name: z.string(),
    level: z._default(z.int().check(z.minimum(0), z.maximum(4)), 4),
    bypassesPlayerLimit: z.optional(z.boolean()),
  }),
);
const banBase = {
  created: z.optional(z.string()),
  source: z.optional(z.string()),
  expires: z.optional(z.string()),
  reason: z.optional(z.string()),
};
export const bannedPlayersSchema = z.array(z.looseObject({ uuid, name: z.string(), ...banBase }));
export const bannedIpsSchema = z.array(z.looseObject({ ip: z.string(), ...banBase }));

/** `usercache.json`: everyone who has joined (name → UUID as this server sees it, incl. offline-mode UUIDs). */
export const usercacheSchema = z.array(
  z.looseObject({ name: z.string(), uuid: z.string(), expiresOn: z.optional(z.string()) }),
);
export const USERCACHE = '/usercache.json';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Case-insensitive lookup in the cache; only well-formed UUIDs and names are returned. */
export function fromUsercache(cache: { name: string; uuid: string }[] | undefined, name: string) {
  const hit = cache?.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return hit && UUID_RE.test(hit.uuid) && isValidName(hit.name)
    ? { name: hit.name, uuid: hit.uuid.toLowerCase() }
    : null;
}

export type WhitelistEntry = z.infer<typeof whitelistSchema>[number];
export type OpEntry = z.infer<typeof opsSchema>[number];
export type BannedPlayer = z.infer<typeof bannedPlayersSchema>[number];
export type BannedIp = z.infer<typeof bannedIpsSchema>[number];

export const PLAYER_FILES = {
  whitelist: '/whitelist.json',
  ops: '/ops.json',
  banned: '/banned-players.json',
  bannedIps: '/banned-ips.json',
} as const;

/** Parses a list file; missing/empty file → []. Throws on malformed JSON so the UI can say so. */
export function parseList<T>(schema: z.ZodMiniType<T[]>, text: string | null): T[] {
  if (text == null || text.trim() === '') return [];
  return schema.parse(JSON.parse(text));
}

export function sanitizeReason(r: string): string {
  // replace control characters (incl. newlines, which would start a new console command) with spaces
  let out = '';
  for (const ch of r) {
    const c = ch.codePointAt(0) ?? 0;
    out += c < 0x20 || c === 0x7f ? ' ' : ch;
  }
  return out.replace(/ {2,}/g, ' ').trim().slice(0, 200);
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6 = /^[0-9a-fA-F:]{2,39}$/;
export const isValidIp = (ip: string) => IPV4.test(ip) || (ip.includes(':') && IPV6.test(ip));

function name(n: string): string {
  if (!isValidName(n)) throw new Error(`Invalid player name: ${n}`);
  return n;
}

/** Console commands (namespaced so plugin overrides like Essentials' /ban or /list don't change behaviour). */
export const cmd = {
  list: () => 'minecraft:list',
  whitelistAdd: (n: string) => `minecraft:whitelist add ${name(n)}`,
  whitelistRemove: (n: string) => `minecraft:whitelist remove ${name(n)}`,
  whitelistOn: () => 'minecraft:whitelist on',
  whitelistOff: () => 'minecraft:whitelist off',
  op: (n: string) => `minecraft:op ${name(n)}`,
  deop: (n: string) => `minecraft:deop ${name(n)}`,
  kick: (n: string, reason = '') =>
    `minecraft:kick ${name(n)}${sanitizeReason(reason) ? ` ${sanitizeReason(reason)}` : ''}`,
  ban: (n: string, reason = '') =>
    `minecraft:ban ${name(n)}${sanitizeReason(reason) ? ` ${sanitizeReason(reason)}` : ''}`,
  pardon: (n: string) => `minecraft:pardon ${name(n)}`,
  banIp: (ip: string, reason = '') => {
    if (!isValidIp(ip)) throw new Error(`Invalid IP: ${ip}`);
    return `minecraft:ban-ip ${ip}${sanitizeReason(reason) ? ` ${sanitizeReason(reason)}` : ''}`;
  },
  pardonIp: (ip: string) => {
    if (!isValidIp(ip)) throw new Error(`Invalid IP: ${ip}`);
    return `minecraft:pardon-ip ${ip}`;
  },
};

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g');
const strip = (l: string) => l.replace(ANSI, '').replace(/\r/g, '');

/** `There are 2 of a max of 20 players online: Steve, Alex` (vanilla / Paper `minecraft:list`). */
export function parseListOutput(line: string): { online: number; max: number; names: string[] } | null {
  // Anchored to the start of the message (after an optional "[time LEVEL]:" log prefix), so a chat
  // line like "<Griefer> There are 3 of a max of 20 players online: …" can't fake the list.
  const m = strip(line).match(
    /^(?:\[[^\]]*\]:?\s*)*There (?:are|is) (\d+) (?:of a max of|out of maximum) (\d+) players? online[.:]?\s*(.*)$/i,
  );
  if (!m) return null;
  const names = (m[3] ?? '')
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter((s) => isValidName(s));
  return { online: Number(m[1]), max: Number(m[2]), names };
}

/** `[12:00:00 INFO]: Steve joined the game` / `Steve left the game`. */
export function parseJoinLeave(line: string): { name: string; joined: boolean } | null {
  const m = strip(line).match(/(?:^|\]:\s*)([A-Za-z0-9_]{3,16}) (joined|left) the game\s*$/);
  return m?.[1] ? { name: m[1], joined: m[2] === 'joined' } : null;
}

/** Remove entries by player name (case-insensitive, like the server). Used for offline edits. */
export function withoutName<T extends { name: string }>(list: T[], n: string): T[] {
  return list.filter((e) => e.name.toLowerCase() !== n.toLowerCase());
}

export const serializeList = (list: unknown[]) => `${JSON.stringify(list, null, 2)}\n`;

/**
 * Approximate last login from a usercache `expiresOn` ("2026-12-10 12:00:00 +0000"): Minecraft writes it as
 * the last profile refresh (login) plus one month. Null when missing or unparsable.
 */
export function lastSeenFromExpiry(expiresOn: string | undefined): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-])(\d{2})(\d{2})$/.exec(expiresOn?.trim() ?? '');
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3]}${m[4]}:${m[5]}`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d;
}

/** usercache entries with valid names/UUIDs, most recently seen first. */
export function knownPlayers(cache: { name: string; uuid: string; expiresOn?: string }[] | undefined) {
  return (cache ?? [])
    .filter((e) => isValidName(e.name) && UUID_RE.test(e.uuid))
    .map((e) => ({ name: e.name, uuid: e.uuid.toLowerCase(), seen: lastSeenFromExpiry(e.expiresOn) }))
    .sort((a, b) => (b.seen?.getTime() ?? 0) - (a.seen?.getTime() ?? 0));
}

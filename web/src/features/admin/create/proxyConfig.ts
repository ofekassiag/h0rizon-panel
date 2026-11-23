// Pure parts of wiring a new proxy to its servers (owner, 2026-11-22: "wire it for real"). The proxy's own config
// is written whole (it was just installed and has never started); each server's files are edited in place, keeping
// comments where the key already exists. Paper reads Velocity forwarding from config/paper-global.yml
// (proxies.velocity), Spigot and its forks read BungeeCord forwarding from spigot.yml (settings.bungeecord); both
// need online-mode=false in server.properties because the proxy checks accounts instead.
// [Unverified on a live proxy: the first real Create with a proxy is the test, see docs/STATUS.md.]

import { parseProperties, serializeProperties } from '@h0/core/minecraft/properties';
import { yamlGet, yamlSet } from '@h0/core/serverConfig';
import yaml from 'js-yaml';

export type ProxyKind = 'velocity' | 'bungeecord' | 'waterfall';
export type Forwarding = 'modern' | 'legacy';

export interface Target {
  /** a name the proxy uses for this server (made safe and unique by `targetNames`) */
  name: string;
  /** host:port the proxy connects to */
  address: string;
}

/** Software that reads config/paper-global.yml (Paper 1.19+ and its forks). */
const PAPER = new Set([
  'paper',
  'purpur',
  'folia',
  'pufferfish',
  'leaves',
  'leaf',
  'gale',
  'divinemc',
  'canvas',
]);
/** Software that reads spigot.yml. */
const SPIGOT = new Set([...PAPER, 'spigot']);

/** What a server behind the proxy needs changed, or why it can't follow the proxy by itself. */
export function forwardingPlan(
  software: string | null,
  kind: ProxyKind,
  forwarding: Forwarding,
): { file: 'paper' | 'spigot' } | { skip: string } {
  const s = (software ?? '').toLowerCase();
  const modern = kind === 'velocity' && forwarding === 'modern';
  if (modern)
    return PAPER.has(s)
      ? { file: 'paper' }
      : { skip: `${software ?? 'This software'} can’t read Velocity forwarding by itself` };
  return SPIGOT.has(s)
    ? { file: 'spigot' }
    : { skip: `${software ?? 'This software'} has no BungeeCord mode` };
}

/** Names a proxy can use as keys: lower case, letters, digits, - and _, unique, in the order given. */
export function targetNames(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((n, i) => {
    const base =
      n
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || `server-${i + 1}`;
    let k = base;
    for (let j = 2; seen.has(k); j++) k = `${base}-${j}`;
    seen.add(k);
    return k;
  });
}

const tomlStr = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** velocity.toml for a fresh proxy: the servers in order (the first is where players land). */
export function velocityToml(o: {
  port: number;
  forwarding: Forwarding;
  targets: Target[];
  motd?: string;
}): string {
  const lines = [
    '# Written by H0rizon Panel when this proxy was created. Velocity adds any setting left out.',
    'config-version = "2.7"',
    `bind = "0.0.0.0:${o.port}"`,
    `motd = ${tomlStr(o.motd ?? '<#09add3>A Velocity Server')}`,
    'show-max-players = 500',
    'online-mode = true',
    'force-key-authentication = true',
    'prevent-client-proxy-connections = false',
    `player-info-forwarding-mode = "${o.forwarding}"`,
    'forwarding-secret-file = "forwarding.secret"',
    'announce-forge = false',
    'kick-existing-players = false',
    'ping-passthrough = "DISABLED"',
    'enable-player-address-logging = true',
    '',
    '[servers]',
    ...o.targets.map((t) => `${tomlStr(t.name)} = ${tomlStr(t.address)}`),
    `try = [${o.targets
      .slice(0, 1)
      .map((t) => tomlStr(t.name))
      .join(', ')}]`,
    '',
    '[forced-hosts]',
    '',
  ];
  return lines.join('\n');
}

/** BungeeCord/Waterfall config.yml for a fresh proxy (it fills in the rest on first start). */
export function bungeeConfig(o: { port: number; targets: Target[]; motd?: string }): string {
  const motd = o.motd ?? 'A BungeeCord server';
  return `# Written by H0rizon Panel when this proxy was created.\n${yaml.dump({
    ip_forward: true,
    online_mode: true,
    servers: Object.fromEntries(
      o.targets.map((t) => [t.name, { motd, address: t.address, restricted: false }]),
    ),
    listeners: [
      {
        host: `0.0.0.0:${o.port}`,
        query_port: o.port,
        motd,
        max_players: 500,
        priorities: o.targets.slice(0, 1).map((t) => t.name),
        force_default_server: false,
        forced_hosts: {},
        tab_list: 'GLOBAL_PING',
        ping_passthrough: false,
        bind_local_address: true,
        query_enabled: false,
        proxy_protocol: false,
      },
    ],
  })}`;
}

/** Sets nested keys in a YAML file, keeping comments when every key is already there; otherwise merges them in. */
export function yamlMerge(text: string | null, values: Record<string, string | boolean>): string {
  const src = text ?? '';
  try {
    let out = src;
    for (const [k, v] of Object.entries(values)) {
      if (yamlGet(out, k) === null) throw new Error('missing');
      out = yamlSet(out, k, String(v));
    }
    return out;
  } catch {
    const doc = ((src.trim() ? yaml.load(src) : {}) ?? {}) as Record<string, unknown>;
    if (typeof doc !== 'object' || Array.isArray(doc)) throw new Error('This YAML file isn’t a map.');
    for (const [k, v] of Object.entries(values)) {
      const keys = k.split('.');
      let at = doc;
      for (const key of keys.slice(0, -1)) {
        const next = at[key];
        at[key] = next && typeof next === 'object' && !Array.isArray(next) ? next : {};
        at = at[key] as Record<string, unknown>;
      }
      at[keys[keys.length - 1] as string] = v;
    }
    return yaml.dump(doc, { lineWidth: -1 });
  }
}

/** paper-global.yml with Velocity forwarding on and this proxy's secret. */
export const paperGlobal = (text: string | null, secret: string) =>
  yamlMerge(text, {
    'proxies.velocity.enabled': true,
    'proxies.velocity.online-mode': true,
    'proxies.velocity.secret': secret,
  });

/** spigot.yml with BungeeCord mode on. */
export const spigotYml = (text: string | null) => yamlMerge(text, { 'settings.bungeecord': true });

/** server.properties with online-mode off (the proxy checks accounts). */
export const offlineProps = (text: string | null) =>
  serializeProperties(parseProperties(text ?? ''), { 'online-mode': 'false' });

/** A random forwarding secret (letters and digits). */
export function newSecret(len = 32): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(b, (x) => abc[x % abc.length]).join('');
}

/** host:port a proxy on the same node reaches a server at: 0.0.0.0 means "every address", so use the node's host. */
export function reachAddress(
  alloc: { ip: string; ip_alias?: string | null; port: number },
  nodeUrl: string,
): string {
  let host = alloc.ip_alias || alloc.ip;
  if (!host || host === '0.0.0.0' || host === '::') {
    try {
      host = new URL(nodeUrl).hostname;
    } catch {
      host = '127.0.0.1';
    }
  }
  return `${host.includes(':') ? `[${host}]` : host}:${alloc.port}`;
}

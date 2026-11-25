// Proxies and the servers behind them (owner, 2026-11-25: "if it's a BungeeCord server make the servers it connects
// to group together"). Calagopus stores no such link, so it is read where the proxy keeps it: the `[servers]` table of
// its velocity.toml, or `servers.*.address` in a BungeeCord/Waterfall config.yml, in its game root (core client file
// routes; admins pass the server checks, upstream shared/src/models/server/mod.rs:648-668). Each address is matched
// to a server in the panel by port and host. The table then lists every server right under its proxy.

import { at } from '@h0/core/minecraft/gameRoot';
import { useQueries } from '@tanstack/react-query';
import yaml from 'js-yaml';
import { useMemo } from 'react';
import { readText, rootOf } from '../create/proxyWiring';
import type { Row } from '../serverFleet';
import type { FleetStatus } from './data';

const PROXY = /velocity|bungee|waterfall|flamecord|travertine/i;

/** A server that looks like a proxy: by its egg's name, or by what it answers a ping with. */
export const isProxy = (r: Row, status: FleetStatus | undefined) =>
  PROXY.test(r.s.egg.name) || PROXY.test(status?.version ?? '');

/** "host:port" addresses a proxy config lists, in order. Unknown formats give []. */
export function proxyTargets(text: string | null, file: 'velocity.toml' | 'config.yml'): string[] {
  if (!text) return [];
  if (file === 'velocity.toml') {
    const out: string[] = [];
    let inServers = false;
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (line.startsWith('[')) {
        inServers = line === '[servers]';
        continue;
      }
      if (!inServers || line.startsWith('#')) continue;
      const m = /^("?[^"=]+"?)\s*=\s*"([^"]+)"\s*$/.exec(line);
      if (m?.[1] && m[2] && m[1].replace(/"/g, '').trim() !== 'try') out.push(m[2]);
    }
    return out;
  }
  try {
    const doc = yaml.load(text) as { servers?: Record<string, { address?: unknown }> } | null;
    return Object.values(doc?.servers ?? {})
      .map((v) => v?.address)
      .filter((a): a is string => typeof a === 'string');
  } catch {
    return [];
  }
}

function split(addr: string): { host: string; port: number } | null {
  const m = /^\[?([^\]]*?)\]?:(\d+)$/.exec(addr.trim());
  if (!m?.[1] || !m[2]) return null;
  return { host: m[1].toLowerCase(), port: Number(m[2]) };
}
const hostOf = (url: string | null | undefined) => {
  try {
    return url ? new URL(url).hostname.toLowerCase() : null;
  } catch {
    return null;
  }
};

/** The servers a proxy's addresses point at: same port, and the same host (an allocation IP or alias, or the node's
 *  hostname); a loopback, docker-bridge or other unmatched host means "on the proxy's own node". */
export function matchBackends(proxy: Row, targets: string[], rows: Row[]): string[] {
  const out: string[] = [];
  for (const t of targets) {
    const a = split(t);
    if (!a) continue;
    const onPort = rows.filter((r) => r.s.uuid !== proxy.s.uuid && r.s.allocation?.port === a.port);
    const node = proxy.s.node as typeof proxy.s.node & { url?: string; public_url?: string | null };
    const exact = onPort.filter((r) => {
      const n = r.s.node as typeof r.s.node & { url?: string; public_url?: string | null };
      return [r.s.allocation?.ip, r.s.allocation?.ip_alias, hostOf(n.url), hostOf(n.public_url)]
        .filter(Boolean)
        .some((h) => String(h).toLowerCase() === a.host);
    });
    const hit = exact.length ? exact : onPort.filter((r) => r.s.node.uuid === node.uuid);
    for (const r of hit.slice(0, 1)) if (!out.includes(r.s.uuid)) out.push(r.s.uuid);
  }
  return out;
}

/** The rows in the same order, except that each proxy's servers follow it (in the proxy's own order). */
export function nestProxies(rows: Row[], links: Map<string, string[]>): Row[] {
  const here = new Set(rows.map((r) => r.s.uuid));
  const parent = parentsOf(links, here);
  const byId = new Map(rows.map((r) => [r.s.uuid, r]));
  const out: Row[] = [];
  const placed = new Set<string>();
  const put = (r: Row) => {
    if (placed.has(r.s.uuid)) return;
    placed.add(r.s.uuid);
    out.push(r);
    for (const id of links.get(r.s.uuid) ?? []) {
      const c = byId.get(id);
      if (c && parent.get(id) === r.s.uuid) put(c);
    }
  };
  for (const r of rows) if (!parent.has(r.s.uuid)) put(r);
  for (const r of rows) put(r); // anything left (a proxy loop) keeps its place
  return out;
}

/** backend uuid → proxy uuid, for proxies shown here; a server behind two proxies stays under the first. */
export function parentsOf(links: Map<string, string[]>, here: Set<string>): Map<string, string> {
  const m = new Map<string, string>();
  for (const [proxy, kids] of links)
    if (here.has(proxy)) for (const k of kids) if (here.has(k) && k !== proxy && !m.has(k)) m.set(k, proxy);
  return m;
}

/** proxy uuid → the uuids of the servers it lists, for every proxy in `rows` (re-read every 5 minutes). */
export function useProxyLinks(rows: Row[], status: Map<string, FleetStatus>): Map<string, string[]> {
  const proxies = rows.filter((r) => isProxy(r, status.get(r.s.uuid)));
  const qs = useQueries({
    queries: proxies.map((p) => ({
      queryKey: ['admin', 'servers', 'proxy-targets', p.s.uuid],
      queryFn: async () => {
        const root = await rootOf(p.s.uuid, (p.s as { startup?: string | null }).startup ?? null);
        if (!root) return [];
        const toml = await readText(p.s.uuid, at(root, 'velocity.toml'));
        if (toml !== null) return proxyTargets(toml, 'velocity.toml');
        return proxyTargets(await readText(p.s.uuid, at(root, 'config.yml')), 'config.yml');
      },
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const key = qs.map((q) => q.dataUpdatedAt).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the query results
  return useMemo(() => {
    const m = new Map<string, string[]>();
    proxies.forEach((p, i) => {
      const t = qs[i]?.data;
      if (t?.length) {
        const kids = matchBackends(p, t, rows);
        if (kids.length) m.set(p.s.uuid, kids);
      }
    });
    return m;
  }, [key, rows]);
}

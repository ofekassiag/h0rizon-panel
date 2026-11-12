/**
 * Calagopus per-server firewall (docs /docs/panel/features/server/network/firewall, source
 * shared/src/models/server/firewall.rs @550027d). First matching rule wins; unmatched traffic is allowed.
 * Empty protocols/sources/ports match everything. Ports are individual u16s (ranges are expanded);
 * sources are CIDRs whose host bits must be zero.
 */
export type Protocol = 'tcp' | 'udp';
export interface FirewallRule {
  action: 'allow' | 'deny';
  protocols?: Protocol[];
  sources?: string[];
  ports?: number[] | null;
  source_file?: string | null;
}

/** "25565, 25570-25572" → [25565, 25570, 25571, 25572]; error text on bad input. Empty → null (all). */
export function parsePorts(text: string): number[] | null | string {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  if (!parts.length) return null;
  const out = new Set<number>();
  for (const p of parts) {
    const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(p);
    if (!m) return `“${p}” is not a port or range.`;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b > 65535 || b < a) return `“${p}” is out of range (1–65535).`;
    if (b - a > 1024) return `“${p}” is too large a range.`;
    for (let i = a; i <= b; i++) out.add(i);
  }
  if (out.size > 1024) return 'At most 1024 ports per rule.';
  return [...out].sort((x, y) => x - y);
}

/** Compact "25565, 25570-25572" for display/editing. */
export function formatPorts(ports: number[] | null | undefined): string {
  if (!ports?.length) return '';
  const s = [...new Set(ports)].sort((a, b) => a - b);
  const out: string[] = [];
  let start = s[0] as number;
  let prev = start;
  for (const p of s.slice(1).concat(Number.NaN)) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    out.push(start === prev ? String(start) : `${start}-${prev}`);
    start = p;
    prev = p;
  }
  return out.join(', ');
}

function ipv4ToBits(ip: string): string | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let bits = '';
  for (const p of parts) {
    // no leading zeros: the backend's address parser rejects "010" (it could mean octal)
    if (!/^(0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255) return null;
    bits += Number(p).toString(2).padStart(8, '0');
  }
  return bits;
}
function ipv6ToBits(ip: string): string | null {
  if (!/^[0-9a-fA-F:]+$/.test(ip) || (ip.match(/::/g)?.length ?? 0) > 1) return null;
  const [head = '', tail] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const groups = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return groups.map((g) => Number.parseInt(g, 16).toString(2).padStart(16, '0')).join('');
}

/** null when valid; otherwise a message. Bare IPs count as /32 or /128. */
export function cidrError(src: string): string | null {
  const [ip = '', len, extra] = src.trim().split('/');
  if (extra !== undefined) return `“${src}” is not a valid address or network.`;
  const bits = ip.includes(':') ? ipv6ToBits(ip) : ipv4ToBits(ip);
  if (!bits) return `“${src}” is not a valid IP address.`;
  if (len === undefined) return null;
  if (!/^\d{1,3}$/.test(len) || Number(len) > bits.length) return `“${src}” has an invalid prefix length.`;
  if (bits.slice(Number(len)).includes('1'))
    return `“${src}” has host bits set. Use the network address (e.g. 10.0.0.0/8).`;
  return null;
}

/** Matches all traffic: no source/port limits, and either no protocol filter or both TCP and UDP. */
export const isCatchAll = (r: FirewallRule) =>
  (!r.protocols?.length || (r.protocols.includes('tcp') && r.protocols.includes('udp'))) &&
  !r.sources?.length &&
  !r.ports?.length &&
  !r.source_file;

export function describeRule(r: FirewallRule): string {
  const proto = r.protocols?.length === 1 ? (r.protocols[0] as string).toUpperCase() : 'TCP & UDP';
  const src = [...(r.sources ?? []), ...(r.source_file ? [`file ${r.source_file}`] : [])];
  const from = src.length ? src.join(', ') : 'any source';
  const to = r.ports?.length
    ? `port${r.ports.length > 1 ? 's' : ''} ${formatPorts(r.ports)}`
    : 'all allocations';
  return `${proto} from ${from} to ${to}`;
}

/** Indexes of rules that can never match because an earlier catch-all covers everything. */
export function shadowed(rules: FirewallRule[]): number[] {
  const first = rules.findIndex(isCatchAll);
  return first === -1 ? [] : rules.map((_, i) => i).filter((i) => i > first);
}

export function unallocatedPorts(rules: FirewallRule[], allocated: number[]): number[] {
  const have = new Set(allocated);
  return [...new Set(rules.flatMap((r) => r.ports ?? []).filter((p) => !have.has(p)))].sort((a, b) => a - b);
}

/** Validates an imported ruleset (JSON array or {rules}). */
export function parseRuleset(raw: unknown): FirewallRule[] | string {
  const arr = Array.isArray(raw) ? raw : (raw as { rules?: unknown })?.rules;
  if (!Array.isArray(arr)) return 'Expected a list of rules.';
  const out: FirewallRule[] = [];
  for (const [i, r] of arr.entries()) {
    if (!r || typeof r !== 'object') return `Rule ${i + 1} is not an object.`;
    const o = r as Record<string, unknown>;
    if (o.action !== 'allow' && o.action !== 'deny') return `Rule ${i + 1}: action must be allow or deny.`;
    const protocols = Array.isArray(o.protocols)
      ? (o.protocols as string[]).filter((p): p is Protocol => p === 'tcp' || p === 'udp')
      : [];
    const sources = Array.isArray(o.sources) ? (o.sources as string[]).map(String) : [];
    const bad = sources.map(cidrError).find(Boolean);
    if (bad) return `Rule ${i + 1}: ${bad}`;
    const ports = Array.isArray(o.ports) ? (o.ports as unknown[]).map(Number) : null;
    if (ports?.some((p) => !Number.isInteger(p) || p < 1 || p > 65535)) return `Rule ${i + 1}: invalid port.`;
    const uniq = ports ? [...new Set(ports)].sort((a, b) => a - b) : null;
    if (uniq && uniq.length > 1024) return `Rule ${i + 1}: at most 1024 ports per rule.`;
    out.push({
      action: o.action,
      protocols,
      sources,
      ports: uniq?.length ? uniq : null,
      source_file: typeof o.source_file === 'string' && o.source_file ? o.source_file : null,
    });
  }
  return out;
}

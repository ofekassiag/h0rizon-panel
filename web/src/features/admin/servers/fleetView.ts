// Admin › All servers ("Focus" view): the pure logic behind the page — the sentence, the segmented bar, the query
// (filters, sort, group) and the empty-state sentences. No React here; ServerList.tsx and its parts render it.
import { ATTENTION, matches, type Row } from '../serverFleet';

export type Bucket = 'running' | 'stopped' | 'attention';
export type GroupBy = 'none' | 'status' | 'node' | 'location' | 'egg' | 'owner';
export type SortBy = 'name' | 'memory' | 'status';

export interface ViewQuery {
  search: string;
  /** a sentence phrase: Running, Stopped or Needs you */
  bucket: Bucket | null;
  /** fine states from the Status filter and the URL `state` (adminState keys) */
  states: string[];
  /** node names */
  nodes: string[];
  /** egg names */
  eggs: string[];
  group: GroupBy;
  sort: SortBy;
}

export const EMPTY_QUERY: ViewQuery = {
  search: '',
  bucket: null,
  states: [],
  nodes: [],
  eggs: [],
  group: 'none',
  sort: 'name',
};

const BUCKETS: Bucket[] = ['attention', 'running', 'stopped'];
export const BUCKET_LABEL: Record<Bucket, string> = {
  attention: 'Needs you',
  running: 'Running',
  stopped: 'Stopped',
};

export const bucketOf = (r: Row): Bucket =>
  ATTENTION.has(r.st.key) ? 'attention' : r.live ? 'running' : 'stopped';

export function summary(rows: Row[]) {
  const c = { running: 0, stopped: 0, attention: 0 };
  for (const r of rows) c[bucketOf(r)] += 1;
  return { servers: rows.length, nodes: new Set(rows.map((r) => r.s.node.uuid)).size, ...c };
}
export type Summary = ReturnType<typeof summary>;

export type SentenceKey = 'servers' | 'nodes' | 'running' | 'stopped' | 'attention';
export interface SentencePart {
  key: SentenceKey;
  n: number;
  text: string;
}

/** "24 servers on 3 nodes. 18 are running, 4 are stopped and 2 need you." — the words after each number. */
export function sentenceParts(s: Summary): SentencePart[] {
  const one = (n: number, a: string, b: string) => (n === 1 ? a : b);
  return [
    { key: 'servers', n: s.servers, text: one(s.servers, 'server', 'servers') },
    { key: 'nodes', n: s.nodes, text: one(s.nodes, 'node', 'nodes') },
    { key: 'running', n: s.running, text: one(s.running, 'is running', 'are running') },
    { key: 'stopped', n: s.stopped, text: one(s.stopped, 'is stopped', 'are stopped') },
    s.attention
      ? { key: 'attention', n: s.attention, text: one(s.attention, 'needs you', 'need you') }
      : { key: 'attention', n: 0, text: 'nothing needs you' },
  ];
}

export type Segment = { kind: 'server'; row: Row } | { kind: 'bucket'; bucket: Bucket; count: number };

/** One segment per server (needs you, running, stopped); above `max` servers, one segment per non-empty bucket. */
export function segments(rows: Row[], max = 120): Segment[] {
  const ordered = [...rows].sort(
    (x, y) => BUCKETS.indexOf(bucketOf(x)) - BUCKETS.indexOf(bucketOf(y)) || x.s.name.localeCompare(y.s.name),
  );
  if (rows.length <= max) return ordered.map((row) => ({ kind: 'server', row }));
  return BUCKETS.map((bucket) => ({
    kind: 'bucket' as const,
    bucket,
    count: rows.filter((r) => bucketOf(r) === bucket).length,
  })).filter((b) => b.count > 0);
}

/** A fine state filter matches like the old list: Offline also takes Stopping and Unknown. */
const inState = (r: Row, f: string[]) =>
  !f.length ||
  f.includes(r.st.key) ||
  (f.includes('offline') && (r.st.key === 'stopping' || r.st.label === 'Unknown'));

const byName = (x: Row, y: Row) => x.s.name.localeCompare(y.s.name);
function order(sort: SortBy) {
  return (x: Row, y: Row) =>
    sort === 'memory'
      ? y.pct - x.pct || (y.used ?? -1) - (x.used ?? -1) || byName(x, y)
      : sort === 'status'
        ? BUCKETS.indexOf(bucketOf(x)) - BUCKETS.indexOf(bucketOf(y)) || byName(x, y)
        : byName(x, y);
}

export function groupKey(r: Row, g: GroupBy): string {
  if (g === 'status') return bucketOf(r);
  if (g === 'node') return r.s.node.name;
  if (g === 'location') return r.s.node.location.name;
  if (g === 'egg') return r.s.egg.name;
  if (g === 'owner') return r.s.owner.username;
  return '';
}

const groupOrder = (g: GroupBy) => (x: string, y: string) =>
  g === 'status' ? BUCKETS.indexOf(x as Bucket) - BUCKETS.indexOf(y as Bucket) : x.localeCompare(y);

/** Filter and sort; when grouped, each group stays together (so groups survive paging). */
export function applyQuery(rows: Row[], q: ViewQuery): Row[] {
  const n = q.search.trim().toLowerCase();
  const go = groupOrder(q.group);
  const o = order(q.sort);
  return rows
    .filter(
      (r) =>
        (!q.bucket || bucketOf(r) === q.bucket) &&
        inState(r, q.states) &&
        (!q.nodes.length || q.nodes.includes(r.s.node.name)) &&
        (!q.eggs.length || q.eggs.includes(r.s.egg.name)) &&
        matches(r.s, n),
    )
    .sort((x, y) => (q.group === 'none' ? 0 : go(groupKey(x, q.group), groupKey(y, q.group))) || o(x, y));
}

export interface Group {
  key: string;
  label: string;
  rows: Row[];
}

/** Rows by group key, groups in order (status: needs you, running, stopped; else by name), rows kept in order. */
export function groupRows(rows: Row[], g: GroupBy): Group[] {
  if (g === 'none') return [{ key: '', label: '', rows }];
  const by = new Map<string, Row[]>();
  for (const r of rows) {
    const key = groupKey(r, g);
    const list = by.get(key);
    if (list) list.push(r);
    else by.set(key, [r]);
  }
  return [...by.keys()]
    .sort(groupOrder(g))
    .map((key) => ({
      key,
      label: g === 'status' ? BUCKET_LABEL[key as Bucket] : key,
      rows: by.get(key) ?? [],
    }));
}

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`;

/** "No servers on node2 are stopped." — what the active filters asked for, in words. */
export function emptySentence(q: ViewQuery): string {
  if (q.bucket === 'attention' && !q.nodes.length && !q.eggs.length && !q.search.trim() && !q.states.length)
    return 'Nothing needs you.';
  const what = q.eggs.length ? `${list(q.eggs)} servers` : 'servers';
  const where = q.nodes.length ? ` on ${list(q.nodes)}` : '';
  const verb =
    q.bucket === 'running'
      ? ' are running'
      : q.bucket === 'stopped'
        ? ' are stopped'
        : q.bucket === 'attention'
          ? ' need you'
          : '';
  const search = q.search.trim() ? ` match “${q.search.trim()}”` : '';
  const tail = verb && search ? `${verb} and${search}` : verb || search;
  return `No ${what}${where}${tail}.`;
}

const GROUPS: GroupBy[] = ['none', 'status', 'node', 'location', 'egg', 'owner'];
const SORTS: SortBy[] = ['name', 'memory', 'status'];
const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** A saved view's query from the server: unknown keys dropped, a wrong type anywhere → null. */
export function validateQuery(x: unknown): ViewQuery | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const q: ViewQuery = { ...EMPTY_QUERY, states: [], nodes: [], eggs: [] };
  if ('search' in o) {
    if (typeof o.search !== 'string') return null;
    q.search = o.search;
  }
  if ('bucket' in o && o.bucket !== null) {
    if (!BUCKETS.includes(o.bucket as Bucket)) return null;
    q.bucket = o.bucket as Bucket;
  }
  for (const k of ['states', 'nodes', 'eggs'] as const)
    if (k in o) {
      if (!strings(o[k])) return null;
      q[k] = o[k] as string[];
    }
  if ('group' in o) {
    if (!GROUPS.includes(o.group as GroupBy)) return null;
    q.group = o.group as GroupBy;
  }
  if ('sort' in o) {
    if (!SORTS.includes(o.sort as SortBy)) return null;
    q.sort = o.sort as SortBy;
  }
  return q;
}

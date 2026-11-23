import type { AdminServer } from '@h0/core/api/types';
import type { Row } from '../serverFleet';
import {
  applyQuery,
  bucketOf,
  EMPTY_QUERY,
  emptySentence,
  groupRows,
  segments,
  sentenceParts,
  summary,
  validateQuery,
} from './fleetView';

let n = 0;
function row(over: { key?: string; node?: string; egg?: string; name?: string; pct?: number } = {}): Row {
  n += 1;
  const key = over.key ?? 'running';
  const node = over.node ?? 'node1';
  const s = {
    uuid: `u${n}`,
    uuid_short: `s${n}`,
    name: over.name ?? `server-${String(n).padStart(3, '0')}`,
    node: { uuid: `id-${node}`, name: node, location: { uuid: 'l', name: 'Frankfurt' } },
    egg: { uuid: 'e', name: over.egg ?? 'Paper' },
    owner: { uuid: 'o', username: 'steve', email: 'steve@example.com' },
    allocation: null,
  } as unknown as AdminServer;
  const live = key === 'running' || key === 'starting';
  return {
    s,
    st: { key, label: key, dot: '' },
    limit: 0,
    pct: over.pct ?? 0,
    live,
    used: live ? 1 : undefined,
  };
}

const fleet = () => {
  n = 0;
  return [
    ...Array.from({ length: 18 }, (_, i) => row({ node: i < 10 ? 'node1' : 'node2' })),
    ...Array.from({ length: 4 }, () => row({ key: 'offline', node: 'node2' })),
    row({ key: 'install_failed', node: 'node3' }),
    row({ key: 'suspended', node: 'node3' }),
  ];
};

describe('fleetView', () => {
  it('summarises the demo fleet', () => {
    expect(summary(fleet())).toEqual({ servers: 24, nodes: 3, running: 18, stopped: 4, attention: 2 });
  });

  it('buckets rows', () => {
    expect(bucketOf(row({ key: 'starting' }))).toBe('running');
    expect(bucketOf(row({ key: 'stopping' }))).toBe('stopped');
    expect(bucketOf(row({ key: 'transferring' }))).toBe('attention');
  });

  it('writes the sentence in the plural', () => {
    expect(sentenceParts(summary(fleet())).map((p) => [p.key, p.n, p.text])).toEqual([
      ['servers', 24, 'servers'],
      ['nodes', 3, 'nodes'],
      ['running', 18, 'are running'],
      ['stopped', 4, 'are stopped'],
      ['attention', 2, 'need you'],
    ]);
  });

  it('writes the sentence in the singular and says when nothing needs you', () => {
    const parts = sentenceParts({ servers: 1, nodes: 1, running: 1, stopped: 1, attention: 0 });
    expect(parts.map((p) => p.text)).toEqual([
      'server',
      'node',
      'is running',
      'is stopped',
      'nothing needs you',
    ]);
    expect(parts.at(-1)?.n).toBe(0);
  });

  it('draws one segment per server, buckets above 120', () => {
    expect(segments(fleet())).toHaveLength(24);
    expect(segments(fleet())[0]).toMatchObject({ kind: 'server' });
    const many = Array.from({ length: 121 }, () => row());
    const b = segments(many);
    expect(b.every((x) => x.kind === 'bucket')).toBe(true);
    expect(b).toEqual([{ kind: 'bucket', bucket: 'running', count: 121 }]);
  });

  it('puts needs-you segments first', () => {
    const s = segments(fleet());
    expect(s[0]?.kind === 'server' && bucketOf(s[0].row)).toBe('attention');
  });

  it('filters by bucket and node', () => {
    const out = applyQuery(fleet(), { ...EMPTY_QUERY, bucket: 'running', nodes: ['node2'] });
    expect(out).toHaveLength(8);
    expect(out.every((r) => r.live && r.s.node.name === 'node2')).toBe(true);
  });

  it('filters by fine state, where offline also takes stopping', () => {
    const rows = [row({ key: 'offline' }), row({ key: 'stopping' }), row()];
    expect(applyQuery(rows, { ...EMPTY_QUERY, states: ['offline'] })).toHaveLength(2);
  });

  it('sorts by status with needs-you first, then by name', () => {
    const out = applyQuery(fleet(), { ...EMPTY_QUERY, sort: 'status' });
    expect(bucketOf(out[0] as Row)).toBe('attention');
    expect(bucketOf(out.at(-1) as Row)).toBe('stopped');
  });

  it('groups by node in name order', () => {
    expect(groupRows(fleet(), 'node').map((g) => [g.label, g.rows.length])).toEqual([
      ['node1', 10],
      ['node2', 12],
      ['node3', 2],
    ]);
    expect(groupRows(fleet(), 'status').map((g) => g.label)).toEqual(['Needs you', 'Running', 'Stopped']);
    expect(groupRows(fleet(), 'none')).toHaveLength(1);
  });

  it('writes empty states as sentences', () => {
    expect(emptySentence({ ...EMPTY_QUERY, bucket: 'stopped', nodes: ['node2'] })).toBe(
      'No servers on node2 are stopped.',
    );
    expect(emptySentence({ ...EMPTY_QUERY, bucket: 'attention' })).toBe('Nothing needs you.');
    expect(emptySentence({ ...EMPTY_QUERY, search: 'zzz' })).toBe('No servers match “zzz”.');
    expect(emptySentence({ ...EMPTY_QUERY, eggs: ['Paper', 'Fabric'], bucket: 'running' })).toBe(
      'No Paper or Fabric servers are running.',
    );
  });

  it('validates a saved query', () => {
    expect(validateQuery({ search: 'x', evil: 1, sort: 'name' })).toEqual({ ...EMPTY_QUERY, search: 'x' });
    expect(validateQuery({ sort: 'nope' })).toBeNull();
    expect(validateQuery({ nodes: 'node1' })).toBeNull();
    expect(validateQuery('x')).toBeNull();
  });
});

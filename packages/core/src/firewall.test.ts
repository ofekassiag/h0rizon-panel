import { describe, expect, it } from 'vitest';
import { cidrError, formatPorts, isCatchAll, parseRuleset, shadowed } from './firewall';

const rule = (o: Record<string, unknown> = {}) =>
  ({ action: 'deny', protocols: [], sources: [], ports: null, source_file: null, ...o }) as never;

describe('firewall helpers (review fixes)', () => {
  it('rejects leading-zero octets like the backend', () => {
    expect(cidrError('010.0.0.1')).not.toBeNull();
    expect(cidrError('10.0.0.0/8')).toBeNull();
    expect(cidrError('0.0.0.0/0')).toBeNull();
  });
  it('de-duplicates ports and enforces 1024 per rule on import', () => {
    expect(formatPorts([5, 5, 6])).toBe('5-6');
    const r = parseRuleset([{ action: 'allow', ports: [25565, 25565] }]);
    expect(Array.isArray(r) && r[0]?.ports).toEqual([25565]);
    expect(parseRuleset([{ action: 'deny', ports: Array.from({ length: 1025 }, (_, i) => i + 1) }])).toMatch(
      /1024/,
    );
  });
  it('treats TCP+UDP with no other limits as catch-all', () => {
    expect(isCatchAll(rule({ protocols: ['tcp', 'udp'] }))).toBe(true);
    expect(isCatchAll(rule({ protocols: ['tcp'] }))).toBe(false);
    expect(
      shadowed([rule({ protocols: ['tcp', 'udp'] }), rule({ action: 'allow', ports: [25565] })]),
    ).toEqual([1]);
  });
});

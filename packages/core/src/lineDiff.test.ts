import { describe, expect, it } from 'vitest';
import { diffStats, hunks, lineDiff } from './lineDiff';

describe('lineDiff', () => {
  it('marks changed lines and numbers both sides', () => {
    const d = lineDiff('a\nb\nc\n', 'a\nB\nc\nd\n');
    expect(d).toEqual([
      { kind: 'same', text: 'a', a: 1, b: 1 },
      { kind: 'del', text: 'b', a: 2 },
      { kind: 'add', text: 'B', b: 2 },
      { kind: 'same', text: 'c', a: 3, b: 3 },
      { kind: 'add', text: 'd', b: 4 },
    ]);
    expect(diffStats(d)).toEqual({ add: 2, del: 1 });
  });
  it('treats CRLF like LF, a final newline as no extra line, and empty text as no lines', () => {
    expect(lineDiff('x\r\ny\r\n', 'x\ny')).toEqual([
      { kind: 'same', text: 'x', a: 1, b: 1 },
      { kind: 'same', text: 'y', a: 2, b: 2 },
    ]);
    expect(lineDiff('', 'one')).toEqual([{ kind: 'add', text: 'one', b: 1 }]);
    expect(lineDiff('one', '')).toEqual([{ kind: 'del', text: 'one', a: 1 }]);
  });
  it('keeps a minimal diff for moved lines and falls back past the limit', () => {
    expect(diffStats(lineDiff('1\n2\n3\n4', '2\n3\n4\n1'))).toEqual({ add: 1, del: 1 });
    const big = lineDiff('a\nb\nc', 'x\ny\nz', 2);
    expect(big.map((l) => l.kind)).toEqual(['del', 'del', 'del', 'add', 'add', 'add']);
  });
  it('folds unchanged runs into gaps with context around changes', () => {
    const old = Array.from({ length: 20 }, (_, i) => `l${i + 1}`).join('\n');
    const d = lineDiff(old, old.replace('l10', 'L10'));
    const h = hunks(d, 2);
    expect(h[0]).toEqual({ kind: 'gap', count: 7 });
    expect(h.filter((x) => x.kind !== 'gap')).toHaveLength(6);
    expect(h.at(-1)).toEqual({ kind: 'gap', count: 8 });
  });
});

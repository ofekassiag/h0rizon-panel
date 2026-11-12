import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, previewRenames, renameOne } from './massRename';

const R = (o: Partial<typeof DEFAULT_RULES>) => ({ ...DEFAULT_RULES, ...o });
const E = (...names: string[]) => names.map((name) => ({ name, directory: false }));

describe('mass rename', () => {
  it('replaces text in the name only by default', () => {
    expect(renameOne('Screenshot 1.png', false, R({ find: 'screenshot', replace: 'shot' }), 0)).toBe(
      'shot 1.png',
    );
    expect(renameOne('a.b.c', false, R({ find: '.', replace: '-' }), 0)).toBe('a-b.c');
  });
  it('supports regex, extension scope, affixes, numbering and case', () => {
    expect(renameOne('world_nether', true, R({ find: '^world_', replace: '', regex: true }), 0)).toBe(
      'nether',
    );
    expect(renameOne('LOG.TXT', false, R({ scope: 'extension', caseMode: 'lower' }), 0)).toBe('LOG.txt');
    expect(renameOne('map.png', false, R({ prefix: 'old-' }), 0)).toBe('old-map.png');
    expect(
      renameOne(
        'map.png',
        false,
        R({ suffix: '-{n}', numbering: { on: true, start: 1, step: 1, pad: 3 } }),
        4,
      ),
    ).toBe('map-005.png');
    expect(renameOne('my server', false, R({ caseMode: 'title' }), 0)).toBe('My Server');
    expect(renameOne('x', false, R({ find: '(', regex: true }), 0)).toBeNull();
  });
  it('blocks clashes and invalid names instead of overwriting', () => {
    const rows = previewRenames(
      E('a.log', 'b.log', 'c.log', 'keep.txt'),
      R({ find: '^[ab]$', replace: 'same', regex: true }),
      new Set(['a.log', 'b.log', 'c.log', 'keep.txt']),
    );
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'unchanged', 'unchanged']);
    expect(
      previewRenames(E('a.log'), R({ find: 'a', replace: 'c' }), new Set(['a.log', 'c.log']))[0]?.status,
    ).toBe('conflict');
    expect(previewRenames(E('a.log'), R({ find: 'a', replace: 'x/y' }), new Set())[0]?.status).toBe(
      'invalid',
    );
    expect(previewRenames(E('a.log'), R({ prefix: 'new-' }), new Set(['a.log']))[0]).toEqual({
      name: 'a.log',
      to: 'new-a.log',
      status: 'renamed',
      ok: true,
    });
  });
});

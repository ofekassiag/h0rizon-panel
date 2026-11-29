import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, moveTo, normalize, step } from './layout';
import { spotlights } from './market';

describe('Home layout', () => {
  it('falls back to the default for missing or broken values', () => {
    expect(normalize(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalize('x')).toEqual(DEFAULT_LAYOUT);
    expect(normalize({ wide: ['nope'] })).toEqual(DEFAULT_LAYOUT);
  });

  it('drops unknown and repeated ids and adds new blocks in their default place', () => {
    const l = normalize({ wide: ['columns'], main: ['shelf', 'shelf', 'bogus'], side: ['attention'] });
    expect(l.wide).toEqual(['stats', 'columns']);
    expect(l.main[0]).toBe('shelf');
    expect(new Set([...l.wide, ...l.main, ...l.side]).size).toBe(13);
  });

  it('moves a block between zones and steps it inside its zone', () => {
    let l = moveTo(DEFAULT_LAYOUT, 'shelf', 'wide', 0);
    expect(l.wide).toEqual(['shelf', 'stats', 'columns']);
    expect(l.main).not.toContain('shelf');
    l = step(l, 'shelf', 1);
    expect(l.wide).toEqual(['stats', 'shelf', 'columns']);
    l = step(DEFAULT_LAYOUT, 'servers', -1);
    expect(l.main[0]).toBe('servers');
  });
});

describe('Spotlight suggestions', () => {
  const f = { name: 'Halevi', memPct: 40, running: true };
  it('skips what is already installed and what the software cannot load', () => {
    const ids = spotlights('plugin', ['CoreProtect', 'Chunky'], f).map((x) => x.rule.slug);
    expect(ids).toEqual(['geyser']);
    expect(spotlights('mod', [], f).map((x) => x.rule.slug)).toEqual(['ledger', 'chunky']);
  });
  it('suggests spark only when memory is high', () => {
    expect(spotlights('plugin', [], f)[0]?.rule.slug).toBe('coreprotect');
    const hot = spotlights('plugin', [], { ...f, memPct: 93 })[0];
    expect(hot?.rule.slug).toBe('spark');
    expect(hot?.head).toBe('Halevi is using 93 % of its memory');
  });
});

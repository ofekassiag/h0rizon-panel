import { describe, expect, it } from 'vitest';
import { arrangeHome, type BadgeView, badgesFor, DEFAULT_LAYOUT } from './marketCatalog';

const S = ['featured', 'trending', 'popular', 'new', 'updated', 'future'].map((id) => ({
  id,
  title: id,
  items: [],
}));

describe('marketplace showcase', () => {
  it('keeps the old order without a layout, presets after the first shelf', () => {
    expect(arrangeHome(S, null).map((s) => s.id)).toEqual([
      'featured',
      'trending',
      'popular',
      'presets',
      'new',
      'updated',
      'future',
    ]);
    expect(arrangeHome(S, DEFAULT_LAYOUT).length).toBe(7);
  });

  it('reorders, hides and renames shelves', () => {
    const got = arrangeHome(S, {
      hero: { off: true },
      shelves: [
        { kind: 'new', title: ' Just out ' },
        { kind: 'presets', hidden: true },
        { kind: 'featured' },
        { kind: 'popular', hidden: true },
      ],
    });
    expect(got.map((s) => [s.id, s.title])).toEqual([
      ['new', 'Just out'],
      ['featured', 'featured'],
      // shelves the layout leaves out (a newer extension's) keep showing, at the end
      ['trending', 'trending'],
      ['updated', 'updated'],
      ['future', 'future'],
    ]);
  });

  it('finds the badges an item wears in the admin order', () => {
    const v: BadgeView = {
      badges: [
        { slug: 'staff-pick', name: 'Staff pick', color: 'accent', icon: 'star' },
        { slug: 'verified', name: 'Verified', color: 'ok', icon: 'check' },
      ],
      on: { 'modrinth:abc': ['verified', 'staff-pick'] },
    };
    expect(badgesFor(v, 'modrinth:abc').map((b) => b.slug)).toEqual(['staff-pick', 'verified']);
    expect(badgesFor(v, 'hangar:x')).toEqual([]);
    expect(badgesFor(null, 'modrinth:abc')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import type { Listing } from './marketCatalog';
import { fuse, nameKey } from './marketFuse';
import { htmlToText, iconData, parseResource, toListing } from './spiget';

const L = (
  provider: Listing['provider'],
  title: string,
  author: string,
  downloads: number,
  extra: Partial<Listing> = {},
): Listing => ({
  provider,
  project_id: `${provider}-${title}`,
  slug: title.toLowerCase(),
  title,
  description: `${title} on ${provider}`,
  author,
  downloads,
  ...extra,
});

describe('nameKey', () => {
  it('ignores case, spaces, punctuation and edition words', () => {
    expect(nameKey('LuckPerms')).toBe(nameKey('Luck Perms'));
    expect(nameKey('WorldEdit for Bukkit')).toBe('worldedit');
    expect(nameKey('CoreProtect - Anti Grief')).toBe('coreprotect');
    expect(nameKey('Chunky [1.8-1.21]')).toBe('chunky');
  });
  it('keeps names that only share a prefix apart', () => {
    expect(nameKey('Multiverse-Core')).not.toBe(nameKey('Multiverse-Portals'));
    expect(nameKey('EssentialsX')).not.toBe(nameKey('Essentials'));
  });
});

describe('fuse', () => {
  it('merges the same plugin across platforms, Modrinth leading, downloads summed', () => {
    const out = fuse([
      [L('modrinth', 'LuckPerms', 'lucko', 9_800_000), L('modrinth', 'Chunky', 'pop4959', 3_100_000)],
      [L('hangar', 'LuckPerms', 'Lucko', 400_000)],
      [
        L('spigot', 'LuckPerms', 'SpigotMC', 2_000_000, { icon_url: 'data:image/png;base64,xx' }),
        L('spigot', 'OnlySpigot', 'SpigotMC', 5),
      ],
    ]);
    expect(out.map((f) => [f.title, f.provider, f.downloads])).toEqual([
      ['LuckPerms', 'modrinth', 12_200_000],
      ['Chunky', 'modrinth', 3_100_000],
      ['OnlySpigot', 'spigot', 5],
    ]);
    expect(out[0]?.sources.map((s) => s.provider)).toEqual(['modrinth', 'hangar', 'spigot']);
    expect(out[0]?.icon_url).toBe('data:image/png;base64,xx');
  });
  it('keeps same-named projects by different authors apart (unless one is SpigotMC)', () => {
    const out = fuse([[L('modrinth', 'Backpacks', 'alice', 1)], [L('hangar', 'Backpacks', 'bob', 1)]]);
    expect(out).toHaveLength(2);
  });
  it('lets a better platform lead when it comes second', () => {
    const out = fuse([[L('spigot', 'Chunky', 'SpigotMC', 10)], [L('modrinth', 'Chunky', 'pop4959', 20)]]);
    expect(out[0]).toMatchObject({ provider: 'modrinth', author: 'pop4959', downloads: 30 });
  });
  it('never merges two rows from the same platform', () => {
    expect(fuse([[L('modrinth', 'A b c', 'x', 1), L('modrinth', 'abc', 'x', 1)]])).toHaveLength(2);
  });
});

describe('spiget', () => {
  it('turns a resource into a listing, tagging proxy plugins', () => {
    const r = parseResource({
      id: 81534,
      name: 'Chunky',
      tag: 'Pre-generate chunks',
      downloads: 650_713,
      testedVersions: ['1.20', '1.21', 'x'],
      updateDate: 1_700_000_000,
      external: false,
      premium: false,
      category: { id: 4 },
      author: { id: 7 },
      icon: { data: 'iVBORw0KGgoAAAANSUhEUgAAAGAAAABg' },
    });
    expect(r).toMatchObject({ id: 81534, tested: ['1.20', '1.21'], proxy: false, author: 7 });
    const l = toListing(r as NonNullable<typeof r>, 'pop4959');
    expect(l).toMatchObject({
      provider: 'spigot',
      project_id: '81534',
      author: 'pop4959',
      categories: ['spigot', 'paper'],
    });
    expect(l.icon_url?.startsWith('data:image/png;base64,')).toBe(true);
    expect(toListing({ ...(r as NonNullable<typeof r>), proxy: true }).categories).toEqual(['bungeecord']);
  });
  it('only accepts base64 PNG or JPEG icons', () => {
    expect(iconData({ data: '/9j/4AAQSkZJRgABAQ' })).toMatch(/^data:image\/jpeg/);
    expect(iconData({ url: 'https://evil' })).toBeNull();
    expect(iconData({ data: 'PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+' })).toBeNull();
  });
  it('strips HTML from descriptions', () =>
    expect(htmlToText('<b>Hi</b><br><script>alert(1)</script><ul><li>One</li></ul>&amp; more')).toBe(
      'Hi\n• One\n& more',
    ));
});

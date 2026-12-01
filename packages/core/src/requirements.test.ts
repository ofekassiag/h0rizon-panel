import { describe, expect, it } from 'vitest';
import { descriptionRequirements as req } from './requirements';

// Sentences below are copied from real Modrinth project descriptions (read 2026-12-01).
describe('descriptionRequirements', () => {
  it('finds Vault and LuckPerms on the EssentialsX page and tells them apart', () => {
    const body =
      '- EssentialsX is designed to use modern permissions plugins - we strongly recommend **[LuckPerms](https://luckperms.net)**. You also need **[Vault](https://www.spigotmc.org/resources/vault.34315/)** for prefix/suffix support.\n- EssentialsX currently supports CraftBukkit, Spigot and [**Paper (recommended)**](https://papermc.io).';
    const r = req(body, 'EssentialsX');
    expect(r.map((m) => [m.name, m.strength])).toEqual([
      ['LuckPerms', 'recommended'],
      ['Vault', 'needs'],
    ]);
    expect(r[1]?.url).toBe('https://www.spigotmc.org/resources/vault.34315/');
    expect(r[1]?.reason).toContain('You also need Vault for prefix/suffix support');
  });

  it('reads a name before "needs to be installed" and "are required"', () => {
    expect(
      req(
        '[**Veinminer**](https://modrinth.com/project/veinminer) needs to be installed too for this addon to work!',
      ).map((m) => m.name),
    ).toEqual(['Veinminer']);
    expect(
      req(
        '### Java 16, Spigot, and [**WolfyUtils**](https://modrinth.com/plugin/wolfyutils) are required!',
      ).map((m) => m.name),
    ).toEqual(['WolfyUtils']);
  });

  it('reads several names after "Requires"', () => {
    const r = req(
      '**Requires [ViaVersion](https://hangar.papermc.io/ViaVersion/ViaVersion) and [ViaBackwards](https://hangar.papermc.io/ViaVersion/ViaBackwards) to be installed..**',
    );
    expect(r.map((m) => m.name)).toEqual(['ViaVersion', 'ViaBackwards']);
  });

  it('marks optional wording as recommended', () => {
    expect(
      req('We recommend [PlaceholderAPI](https://modrinth.com/plugin/placeholderapi) for placeholders.')[0],
    ).toMatchObject({
      name: 'PlaceholderAPI',
      strength: 'recommended',
    });
    expect(req('Optionally depends on [Vault](https://example.com/v).')[0]?.strength).toBe('recommended');
    // "works with" alone is not a requirement
    expect(req('Works with [PlaceholderAPI](https://modrinth.com/plugin/placeholderapi).')).toEqual([]);
  });

  it('reads a "Dependencies:" list of plain names', () => {
    expect(req('**Dependencies:** Vault, ProtocolLib and PlaceholderAPI').map((m) => m.name)).toEqual([
      'Vault',
      'ProtocolLib',
      'PlaceholderAPI',
    ]);
    expect(req('Soft dependencies: Vault')[0]?.strength).toBe('recommended');
  });

  it('reads links in an HTML description', () => {
    const r = req(
      '<p>You need <a href="https://www.spigotmc.org/resources/vault.34315/">Vault</a> installed.</p>',
    );
    expect(r).toEqual([
      expect.objectContaining({ name: 'Vault', url: 'https://www.spigotmc.org/resources/vault.34315/' }),
    ]);
  });

  it('skips platforms, Java, help links and its own name', () => {
    expect(req('Skript requires [Paper](https://papermc.io/software/paper/) to work.')).toEqual([]);
    expect(req('Paper **1.21.4** or newer with **Java 25** (or higher) is required.')).toEqual([]);
    expect(
      req('If you need help with anything, hop on [Discord](https://discord.gg/intellectualsites).'),
    ).toEqual([]);
    expect(
      req(
        'If you need any support you can **[join our Discord server](https://skinsrestorer.net/discord),**',
      ),
    ).toEqual([]);
    expect(
      req(
        'If you need to customize the translation, you can follow our [override customize system](https://x.io/docs)!',
      ),
    ).toEqual([]);
    expect(req('Requires [Vault](https://example.com/v) and itself', 'Vault')).toEqual([]);
  });

  it('ignores labels and names that sit on the wrong side of the trigger', () => {
    expect(req('**Mineable Spawners:** Require Silk Touch or certain pickaxes.')).toEqual([]);
    expect(req('- **XP Requirements** - Configure XP required to level up for each skill.')).toEqual([]);
    expect(req('**Required on the server** -- or in single-player.')).toEqual([]);
  });

  it('skips domains, file names, struck-through lines and "the …" phrases', () => {
    expect(
      req(
        'If you need a server, see [dc.mutils.net](https://dc.mutils.net) or [linking.yml](https://x.io/linking).',
      ),
    ).toEqual([]);
    expect(
      req(
        'Please report it on [the Issues page](https://github.com/x/y/issues) as this plugin requires [the Issues page](https://x.io).',
      ),
    ).toEqual([]);
    expect(
      req(
        '~~This mod requires the [Architectury API](https://modrinth.com/mod/architectury-api) to be installed~~',
      ),
    ).toEqual([]);
  });

  it('only keeps https links and drops community hosts', () => {
    expect(req('You need [Vault](http://insecure.example/v).')[0]?.url).toBeNull();
    expect(req('You need [Vault](javascript:alert(1)).')[0]?.url).toBeNull();
    expect(req('You need [Vault](https://discord.gg/abc).')[0]?.url).toBeNull();
  });

  it('stays fast on hostile input', () => {
    const t0 = Date.now();
    for (const bad of [
      '*'.repeat(200_000),
      `Dependencies${' '.repeat(200_000)}`,
      '<a href="x">'.repeat(15_000),
      '<a '.repeat(60_000),
      '<img '.repeat(40_000),
      '<'.repeat(200_000),
      '['.repeat(200_000),
      `${'*'.repeat(1_900)}\n`.repeat(30),
      `${'<a href="x">'.repeat(150)}\n`.repeat(30),
      `${'<'.repeat(1_900)}\n`.repeat(30),
    ])
      req(bad);
    expect(Date.now() - t0).toBeLessThan(2_000);
  });

  it('copes with empty and huge input', () => {
    expect(req('')).toEqual([]);
    expect(req(`${'You need **Vault**. '.repeat(5000)}`).length).toBeLessThanOrEqual(8);
    expect(req('x'.repeat(200_000))).toEqual([]);
  });
});

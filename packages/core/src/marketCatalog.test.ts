import {
  type CatalogRegistry,
  catalogProviders,
  isProvider,
  type ListingDetail,
  normalizeDetail,
  providerPage,
} from './marketCatalog';

describe('FTB and ATLauncher in the catalog', () => {
  it('are providers', () => {
    expect(isProvider('ftb')).toBe(true);
    expect(isProvider('atlauncher')).toBe(true);
    expect(isProvider('technic')).toBe(false);
  });

  it('uses the active provider registry while respecting disabled sources', () => {
    const registry: CatalogRegistry = {
      categories: [
        {
          id: 'plugin',
          label: 'Plugins',
          description: '',
          providers: ['modrinth', 'hangar', 'curseforge'],
          install: 'supported',
        },
        {
          id: 'modpack',
          label: 'Modpacks',
          description: '',
          providers: ['modrinth', 'ftb', 'atlauncher'],
          install: 'supported',
        },
      ],
      disabledSources: ['hangar', 'atlauncher'],
    };
    expect(catalogProviders('plugin', registry)).toEqual(['modrinth', 'curseforge', 'spigot']);
    expect(catalogProviders('modpack', registry)).toEqual(['modrinth', 'ftb']);
    expect(catalogProviders('world', registry)).toEqual([]);
  });

  it('pages on their sites when the extension gave none', () => {
    expect(providerPage('ftb', '79', 'ftb-skies', 'FTB Skies')).toBe(
      'https://www.feed-the-beast.com/modpacks/79-ftb-skies',
    );
    expect(providerPage('atlauncher', 'x', '', 'Sky Factory 4!')).toBe(
      'https://atlauncher.com/pack/SkyFactory4',
    );
    expect(providerPage('modrinth', 'x', 'y', 'z')).toBeNull();
  });

  it('a detail without gallery, authors or links reads as empty lists', () => {
    const d = normalizeDetail({
      provider: 'atlauncher',
      project_id: 'a',
      title: 'A',
    } as unknown as ListingDetail);
    expect(d).toMatchObject({
      gallery: [],
      authors: [],
      categories: [],
      loaders: [],
      game_versions: [],
      links: {},
    });
  });
});

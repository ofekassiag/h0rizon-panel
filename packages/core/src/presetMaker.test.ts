import { describe, expect, it } from 'vitest';
import type { Version } from './modrinth';
import { addableKinds, loadersFor, pickVersion, scratchManifest } from './presetMaker';

const v = (id: string, mc: string[], loaders: string[], type = 'release', date = '2026-01-01'): Version => ({
  id,
  name: id,
  version_number: id,
  version_type: type,
  game_versions: mc,
  loaders,
  date_published: date,
  files: [],
});

describe('preset maker', () => {
  it('knows what each software can carry', () => {
    expect(addableKinds('paper')).toEqual(['plugin', 'datapack']);
    expect(addableKinds('fabric')[0]).toBe('mod');
    expect(addableKinds('vanilla')).toEqual(['datapack']);
    expect(loadersFor('purpur', 'plugin')).toContain('purpur');
  });

  it('picks the newest release that fits, else a beta', () => {
    const list = [
      v('old', ['1.21.4'], ['paper'], 'release', '2025-01-01'),
      v('new', ['1.21.4'], ['paper'], 'release', '2026-02-01'),
      v('beta', ['1.21.4'], ['paper'], 'beta', '2026-03-01'),
      v('other', ['1.20.1'], ['paper'], 'release', '2026-04-01'),
      v('fab', ['1.21.4'], ['fabric'], 'release', '2026-05-01'),
    ];
    expect(pickVersion(list, '1.21.4', ['paper'])?.id).toBe('new');
    expect(pickVersion([list[2] as Version], '1.21.4', ['paper'])?.id).toBe('beta');
    expect(pickVersion(list, '1.19', ['paper'])).toBeNull();
  });

  it('builds a manifest with unique ids and only changed properties', () => {
    const m = scratchManifest({
      name: ' Cozy ',
      version: '1.0.0',
      software: 'paper',
      mc: '1.21.4',
      java: 21,
      picks: [
        { kind: 'plugin', provider: 'modrinth', project: 'a', version: 'v1', title: 'Essentials X' },
        { kind: 'plugin', provider: 'hangar', project: 'b', version: '2', title: 'Essentials-X' },
      ],
      properties: { difficulty: 'hard', gamemode: 'survival', motd: '  ' },
    });
    expect(m.name).toBe('Cozy');
    expect(m.components.map((c) => c.id)).toEqual(['essentials-x', 'essentials-x-2']);
    expect(m.properties).toEqual({ difficulty: 'hard' });
    expect(m.java).toEqual({ min: 21 });
    expect(m.software).toEqual({ id: 'paper', version: '1.21.4' });
  });
});

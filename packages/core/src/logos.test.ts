import { describe, expect, it } from 'vitest';
import { platformLogo, softwareLogo } from './logos';

describe('logos', () => {
  it('maps ids, tags and names to bundled files', () => {
    expect(softwareLogo('PAPER')).toBe('/logos/paper.png');
    expect(softwareLogo('NeoForge')).toBe('/logos/neoforge.png');
    expect(softwareLogo('bukkit')).toBe('/logos/spigot.png');
    expect(softwareLogo('Legacy Fabric')).toBe('/logos/legacy_fabric.png');
    expect(softwareLogo('something')).toBeNull();
    expect(platformLogo('spigot')).toBe('/logos/spigot.png');
    expect(platformLogo('modrinth')).toBe('/logos/modrinth.svg');
    expect(platformLogo('github')).toBeNull();
  });
});

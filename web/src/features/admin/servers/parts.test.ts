import { jarIcon, softwareLabel } from './parts';

describe('jarIcon', () => {
  it('uses the bundled logo for the software the label names', () => {
    expect(jarIcon('Paper 1.21.4', undefined)).toBe('/logos/paper.png');
    expect(jarIcon('Velocity 3.4.0-SNAPSHOT', undefined)).toBe('/logos/velocity.png');
    expect(jarIcon('NeoForge 21.1.77', undefined)).toBe('/logos/neoforge.png');
  });

  it('shows the vanilla logo for a bare Minecraft version or the Minecraft server type', () => {
    expect(jarIcon('1.21.4', undefined)).toBe('/logos/vanilla.png');
    expect(jarIcon('Minecraft', undefined)).toBe('/logos/vanilla.png');
    expect(jarIcon('Minecraft Java', undefined)).toBe('/logos/vanilla.png');
  });

  it('has no logo for software it does not know', () => {
    expect(jarIcon('Rust', undefined)).toBeNull();
    expect(jarIcon('', undefined)).toBeNull();
  });
});

describe('softwareLabel', () => {
  const s = { egg: { name: 'Paper' } } as unknown as Parameters<typeof softwareLabel>[0];
  const st = (version: string) => ({ reachable: true, version }) as Parameters<typeof softwareLabel>[1];

  it('drops Minecraft colour and style codes from the version the game reports', () => {
    expect(softwareLabel(s, st('§c§lMAINTENANCE §7- back soon'))).toBe('MAINTENANCE - back soon');
    expect(softwareLabel(s, st('§x§f§f§0§0§0§0Paper 1.21.4'))).toBe('Paper 1.21.4');
  });

  it('falls back to the server type when nothing is left', () => {
    expect(softwareLabel(s, st('§r§l  '))).toBe('Paper');
  });
});

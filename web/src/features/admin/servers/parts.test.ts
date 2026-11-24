import { jarIcon } from './parts';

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

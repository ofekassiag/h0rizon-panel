import { describe, expect, it } from 'vitest';
import { completeCommand, isMinecraftEgg } from './commands';

describe('console command completion', () => {
  it('suggests vanilla commands by prefix', () => {
    expect(completeCommand('whi').map((c) => c.name)).toEqual(['whitelist']);
    expect(completeCommand('/game').map((c) => c.name)).toEqual(['gamemode', 'gamerule']);
    expect(completeCommand('s')).toEqual([]); // too short
    expect(completeCommand('say hi')).toEqual([]); // already has arguments
    expect(completeCommand('seed')).toEqual([]); // exact match: nothing to complete
    expect(completeCommand('stop').map((c) => c.name)).toEqual(['stopsound']);
  });

  it('knows game servers from proxies', () => {
    expect(isMinecraftEgg('Paper')).toBe(true);
    expect(isMinecraftEgg('Forge Enhanced')).toBe(true);
    expect(isMinecraftEgg('Velocity')).toBe(false);
    expect(isMinecraftEgg('Rust')).toBe(false);
    expect(isMinecraftEgg(undefined)).toBe(false);
  });
});

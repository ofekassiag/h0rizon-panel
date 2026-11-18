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

describe('console completions and checks', () => {
  it('suggests commands then history', async () => {
    const { suggest } = await import('./commands');
    const s = suggest('gam', ['gamemode creative Alex', 'say hi'], true);
    expect(s.map((x) => x.value)).toEqual(['gamemode', 'gamerule', 'gamemode creative Alex']);
    expect(s[0]?.hint).toBe('Set a player’s game mode');
    expect(s[2]?.hint).toBe('From history');
    expect(suggest('gamemode c', ['gamemode creative Alex'], true).map((x) => x.value)).toEqual([
      'gamemode creative Alex',
    ]);
    expect(suggest('', [], true)).toEqual([]);
    expect(suggest('g', [], true).map((x) => x.value)).toContain('gamemode');
    expect(suggest('/', [], true, 100).length).toBeGreaterThan(60);
    // the software's own commands join vanilla; proxies get only theirs
    expect(suggest('pl', [], true, 10, 'Paper').map((x) => x.value)).toContain('plugins');
    expect(suggest('gl', [], false, 10, 'Velocity').map((x) => x.value)).toEqual(['glist']);
    expect(suggest('gam', [], false, 10, 'Velocity')).toEqual([]);
    expect(suggest('gam', [], false)).toEqual([]);
  });
  it('rejects a command that misses its required argument', async () => {
    const { checkCommand } = await import('./commands');
    expect(checkCommand('op')).toBe('Missing a player name');
    expect(checkCommand('op Steve')).toBeNull();
    expect(checkCommand('give Steve')).toBe('Missing an item');
    expect(checkCommand('whitelist add')).toBe('Missing a player name');
    expect(checkCommand('whitelist list')).toBeNull();
    expect(checkCommand('list')).toBeNull();
    expect(checkCommand('teleport')).toBe('Missing a player or target');
    expect(checkCommand('plugins')).toBeNull();
    expect(checkCommand('ban Steve')).toBeNull();
  });
});

describe('command descriptions', () => {
  it('describes every vanilla command', async () => {
    const { MC_COMMANDS, MC_DESCRIPTIONS } = await import('./commands');
    expect(Object.keys(MC_COMMANDS).filter((k) => !MC_DESCRIPTIONS[k])).toEqual([]);
  });
});

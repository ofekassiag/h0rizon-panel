import { describe, expect, it } from 'vitest';
import { motdPlain, parseMotd } from './motd';

describe('MOTD parsing', () => {
  it('applies colours and formats, colour resets formats', () => {
    const [l1] = parseMotd('§a§lGreen bold§r plain §cred');
    expect(l1).toEqual([
      { text: 'Green bold', color: '#55FF55', bold: true },
      { text: ' plain ', color: '#AAAAAA' },
      { text: 'red', color: '#FF5555' },
    ]);
  });
  it('reads escaped section signs and a second line', () => {
    const lines = parseMotd('§6Gold\nLine two');
    expect(lines).toHaveLength(2);
    expect(lines[0]?.[0]).toEqual({ text: 'Gold', color: '#FFAA00' });
    expect(motdPlain('§6A Minecraft Server\n§7second')).toBe('A Minecraft Server\nsecond');
  });
  it('keeps a trailing § and ignores unknown codes', () => {
    expect(motdPlain('50%§')).toBe('50%§');
    expect(motdPlain('§zx')).toBe('x');
  });
});

describe('MOTD input mapping', async () => {
  const { motdFromInput, motdToInput, parseMotd } = await import('./motd');
  it('shows line breaks as \\n and turns typed escapes into real characters', () => {
    expect(motdToInput('A\nB')).toBe('A\\nB');
    expect(motdFromInput('A\\nB')).toBe('A\nB');
    expect(motdFromInput('\\u00A7aGreen')).toBe('§aGreen');
    expect(motdFromInput(motdToInput('C:\\x\nnext'))).toBe('C:\\x\nnext');
    expect(parseMotd(motdFromInput('§aHi\\n§cThere'))).toHaveLength(2);
  });
});

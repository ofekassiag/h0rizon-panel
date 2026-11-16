import { describe, expect, it } from 'vitest';
import { at, instanceRoot, isMultiInstance, trimLine } from './gameRoot';

describe('game root', () => {
  it('recognises the H0rizon egg launcher', () => {
    expect(isMultiInstance({ startup: 'sh .h0/boot.sh' })).toBe(true);
    expect(isMultiInstance({ startup: '.h0/boot.sh --x' })).toBe(true);
    expect(isMultiInstance({ startup: 'java -jar server.jar' })).toBe(false);
    expect(isMultiInstance({ startup: null })).toBe(false);
  });
  it('reads the active instance and rejects bad slugs', () => {
    expect(instanceRoot('survival\n')).toBe('/instances/survival');
    expect(instanceRoot('../etc')).toBeNull();
    expect(instanceRoot('')).toBeNull();
    expect(trimLine('  a  \nb')).toBe('a');
  });
  it('joins paths under a root', () => {
    expect(at('/', 'eula.txt')).toBe('/eula.txt');
    expect(at('/instances/a/', '/ops.json')).toBe('/instances/a/ops.json');
  });
});

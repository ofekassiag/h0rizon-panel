import { describe, expect, it } from 'vitest';
import { phpRegex, ruleInfo, validateVariable } from './rules';

describe('startup rules (review fixes)', () => {
  it('understands the int/num aliases', () => {
    expect(ruleInfo(['required', 'int', 'min:1024']).numeric).toBe(true);
    expect(validateVariable(['required', 'int', 'min:1024'], '25565')).toBeNull();
    expect(validateVariable(['required', 'int', 'min:1024'], '80')).toMatch(/at least 1024/);
    expect(validateVariable(['num'], 'abc')).toMatch(/number/);
  });
  it('skips PHP-only regex features instead of failing valid values', () => {
    expect(phpRegex('/^a b$/x')).toBeNull();
    expect(phpRegex('/\\A[a-z]+\\z/')).toBeNull();
    expect(phpRegex('/^(?>a+)b$/')).toBeNull();
    expect(validateVariable(['regex:/\\A[a-z]+\\z/'], 'paper')).toBeNull();
    expect(phpRegex('/^[a-z]+$/i')?.test('Paper')).toBe(true);
  });
});

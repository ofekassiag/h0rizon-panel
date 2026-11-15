import { describe, expect, it } from 'vitest';
import { firstFactor, safeNext, validateRegister } from './next';

describe('safeNext', () => {
  const o = 'https://panel.ofekassiag.com';
  it('keeps same-origin paths', () => {
    expect(safeNext('/servers/a?x=1#y', o)).toBe('/servers/a?x=1#y');
  });
  it('rejects anything that leaves the origin', () => {
    for (const n of [
      '//evil.com',
      '/\\evil.com',
      '/\t/evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      null,
    ])
      expect(safeNext(n, o)).toBe('/');
  });
});

describe('register rules', () => {
  it('matches Calagopus limits', () => {
    expect(validateRegister({ username: 'ab', email: 'a@b.co', password: '12345678' })).toMatch(/3–15/);
    expect(validateRegister({ username: 'steve_1', email: 'nope', password: '12345678' })).toMatch(/email/);
    expect(validateRegister({ username: 'steve_1', email: 'a@b.co', password: 'short' })).toMatch(/8/);
    expect(validateRegister({ username: 'steve_1', email: 'a@b.co', password: '12345678' })).toBeNull();
  });
  it('prefers the authenticator app', () => {
    expect(firstFactor(['email', 'totp'])).toBe('totp');
    expect(firstFactor(['email'])).toBe('email');
    expect(firstFactor([])).toBe('recovery');
  });
});

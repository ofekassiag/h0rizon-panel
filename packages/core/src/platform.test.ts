import { afterEach, describe, expect, it, vi } from 'vitest';
import { platform, setPlatform } from './platform';
import { storage } from './storage';

afterEach(() => {
  setPlatform(null);
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('platform (web)', () => {
  it('is web without the Tauri bridge and uses this origin', () => {
    expect(platform().kind).toBe('web');
    expect(platform().apiBase()).toBe(window.location.origin);
    expect(platform().auth()).toEqual({});
  });
  it('opens app routes only', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(platform().openWindow('https://evil.example/', 'x')).toBe(false);
    expect(platform().openWindow('//evil.example/', 'x')).toBe(false);
    platform().openWindow('/popout/abc', 'h0-console-abc', 'popup');
    expect(open).toHaveBeenCalledWith('/popout/abc', 'h0-console-abc', 'popup');
  });
  it('opens only http(s) external links, with noopener', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    platform().openExternal('javascript:alert(1)');
    expect(open).not.toHaveBeenCalled();
    platform().openExternal('https://mclo.gs/abc');
    expect(open).toHaveBeenCalledWith('https://mclo.gs/abc', '_blank', 'noopener,noreferrer');
  });
});

describe('storage', () => {
  it('round-trips and validates', () => {
    storage.set('h0:t', 'b');
    expect(storage.pick('h0:t', ['a', 'b'] as const, 'a')).toBe('b');
    storage.set('h0:t', 'zzz');
    expect(storage.pick('h0:t', ['a', 'b'] as const, 'a')).toBe('a');
    storage.set('h0:j', '{bad');
    expect(storage.json('h0:j', [1])).toEqual([1]);
    storage.setJson('h0:j', { a: 1 });
    expect(storage.json('h0:j', {})).toEqual({ a: 1 });
    storage.remove('h0:j');
    expect(storage.get('h0:j')).toBeNull();
  });
  it('survives a throwing localStorage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => storage.set('h0:x', '1')).not.toThrow();
    expect(storage.get('h0:x')).toBeNull();
  });
});

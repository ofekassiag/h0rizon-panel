import { describe, expect, it } from 'vitest';
import { branding, brandUrl } from './branding';

describe('branding', () => {
  it('keeps the H0rizon mark for Calagopus defaults', () => {
    expect(branding({ name: 'H0rizon', url: 'https://old.example', icon: '/icon.svg' })).toEqual({
      name: 'H0rizon',
      icon: null,
      iconLight: null,
      banner: null,
      bannerLight: null,
    });
    expect(branding(undefined).name).toBe('H0rizon');
    expect(branding({ name: '  ' }).name).toBe('H0rizon');
  });
  it('resolves custom files against the Calagopus URL and falls back dark → light', () => {
    const b = branding({
      name: 'Acme',
      url: 'https://old.example',
      icon: '/assets/logo.png',
      banner: 'https://cdn.example/b.jpg',
    });
    expect(b.icon).toBe('https://old.example/assets/logo.png');
    expect(b.iconLight).toBe(b.icon);
    expect(b.bannerLight).toBe('https://cdn.example/b.jpg');
  });
  it('rejects non-https schemes', () => {
    expect(brandUrl('javascript:alert(1)', 'https://old.example')).toBeNull();
    expect(brandUrl('data:image/svg+xml,<svg/>', 'https://old.example')).toBeNull();
    expect(brandUrl('http://evil.example/x.png', null)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { classicServerUrl, classicUrl } from './handoff';

describe('hand-off to the classic panel', () => {
  it('builds stock server URLs from the short uuid', () => {
    expect(classicServerUrl('a4ed0a21', 'schedules')).toBe(
      'https://old.ofekassiag.com/server/a4ed0a21/schedules',
    );
    expect(classicServerUrl('a4ed0a21', 'users')).toBe('https://old.ofekassiag.com/server/a4ed0a21/subusers');
    expect(classicServerUrl('a4ed0a21', 'console')).toBe('https://old.ofekassiag.com/server/a4ed0a21');
  });
  it('never builds a URL from something that is not a short uuid', () => {
    expect(classicServerUrl('../admin', 'files')).toBe('https://old.ofekassiag.com/');
  });
  it('maps global pages', () => {
    expect(classicUrl('admin')).toBe('https://old.ofekassiag.com/admin');
  });
});

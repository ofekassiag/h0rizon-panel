import { describe, expect, it } from 'vitest';
import { type Announcement, annText, canDismiss, dismissState, dismissValue } from './announcements';
import { markdown, safeHref } from './markdown';

const a = (o: Partial<Announcement> = {}): Announcement => ({
  uuid: 'u1',
  type: 'info',
  dismissible: true,
  dismissible_end: null,
  title: 'Maintenance',
  title_translations: { he: 'תחזוקה' },
  content: 'Tonight',
  content_translations: {},
  ...o,
});
const NOW = Date.parse('2026-11-16T12:00:00Z');

describe('announcement dismissal (stock rules)', () => {
  it('never hides a non-dismissible one', () => {
    expect(dismissState(a({ dismissible: false }), 'null', NOW).hidden).toBe(false);
    expect(canDismiss(a({ dismissible: false }), NOW)).toBe(false);
  });
  it('holds until the admin changes or passes dismissible_end', () => {
    expect(dismissState(a(), 'null', NOW)).toEqual({ hidden: true, stale: false });
    const end = '2026-11-20T00:00:00Z';
    expect(dismissValue(a({ dismissible_end: end }))).toBe(end);
    expect(dismissState(a({ dismissible_end: end }), end, NOW).hidden).toBe(true);
    expect(dismissState(a({ dismissible_end: '2026-11-21T00:00:00Z' }), end, NOW)).toEqual({
      hidden: false,
      stale: true,
    });
    expect(
      dismissState(a({ dismissible_end: '2026-11-01T00:00:00Z' }), '2026-11-01T00:00:00Z', NOW).hidden,
    ).toBe(false);
    expect(canDismiss(a({ dismissible_end: '2026-11-01T00:00:00Z' }), NOW)).toBe(false);
  });
  it('uses the translation when there is one', () => {
    expect(annText(a(), 'he')).toEqual({ title: 'תחזוקה', content: 'Tonight' });
    expect(annText(a(), 'en').title).toBe('Maintenance');
  });
});

describe('markdown subset', () => {
  it('parses paragraphs, lists and inline marks', () => {
    expect(markdown('Hello **big** *world*\nline two\n\n- a\n- `b`')).toEqual([
      {
        t: 'p',
        c: [
          { t: 'text', v: 'Hello ' },
          { t: 'b', c: [{ t: 'text', v: 'big' }] },
          { t: 'text', v: ' ' },
          { t: 'i', c: [{ t: 'text', v: 'world' }] },
          { t: 'br' },
          { t: 'text', v: 'line two' },
        ],
      },
      { t: 'ul', items: [[{ t: 'text', v: 'a' }], [{ t: 'code', v: 'b' }]] },
    ]);
  });
  it('keeps unsafe links as text', () => {
    expect(markdown('[x](javascript:alert(1))')[0]).toEqual({
      t: 'p',
      c: [
        { t: 'text', v: '[x](javascript:alert(1)' },
        { t: 'text', v: ')' },
      ],
    });
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('/status')).toBe('/status');
    expect(markdown('[docs](https://calagopus.com)')[0]).toEqual({
      t: 'p',
      c: [{ t: 'a', href: 'https://calagopus.com/', c: [{ t: 'text', v: 'docs' }] }],
    });
  });
  it('never produces HTML', () => {
    expect(JSON.stringify(markdown('<img src=x onerror=alert(1)>'))).toContain('"t":"text"');
  });
});

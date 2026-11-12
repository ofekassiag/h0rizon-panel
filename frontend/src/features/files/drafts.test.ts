import { afterEach, describe, expect, it } from 'vitest';
import {
  claimDrafts,
  clearDrafts,
  DRAFT_MAX_CHARS,
  DRAFT_TTL_MS,
  draftNames,
  endDrafts,
  hashText,
  purgeDrafts,
  readDraft,
  writeDraft,
} from './drafts';

afterEach(() => localStorage.clear());

describe('editor drafts', () => {
  it('stores, expires and clears drafts', () => {
    expect(writeDraft('s', '/a', 'x', hashText('y'))).toBe(true);
    expect(readDraft('s', '/a')?.content).toBe('x');
    expect(readDraft('s', '/a', Date.now() + DRAFT_TTL_MS + 1)).toBeNull();
    expect(localStorage.length).toBe(0);
    writeDraft('s', '/a', 'x', '');
    writeDraft('s', '/b', 'y', '');
    localStorage.setItem('unrelated', '1');
    clearDrafts();
    expect(localStorage.length).toBe(1);
  });

  it('refuses huge drafts and purges old ones', () => {
    expect(writeDraft('s', '/big', 'x'.repeat(DRAFT_MAX_CHARS + 1), '')).toBe(false);
    localStorage.setItem('h0:draft:s:/old', JSON.stringify({ content: 'x', base: '', at: 0 }));
    purgeDrafts();
    expect(localStorage.length).toBe(0);
  });

  it('hashes text stably', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });

  it('lists drafts directly in a folder', () => {
    writeDraft('s', '/server.properties', 'x', '');
    writeDraft('s', '/plugins/a.yml', 'x', '');
    writeDraft('s', '/plugins/sub/b.yml', 'x', '');
    writeDraft('other', '/eula.txt', 'x', '');
    expect([...draftNames('s', '/')]).toEqual(['server.properties']);
    expect([...draftNames('s', '/plugins')]).toEqual(['a.yml']);
    expect(draftNames('s', '/plugins', Date.now() + DRAFT_TTL_MS + 1).size).toBe(0);
  });

  it('belongs to one account and stops at sign-out', () => {
    claimDrafts('user-a');
    writeDraft('s', '/a', 'secret', '');
    claimDrafts('user-a');
    expect(readDraft('s', '/a')?.content).toBe('secret');
    claimDrafts('user-b'); // someone else signs in on this browser
    expect(readDraft('s', '/a')).toBeNull();
    writeDraft('s', '/a', 'x', '');
    endDrafts();
    expect(readDraft('s', '/a')).toBeNull();
    expect(writeDraft('s', '/a', 'late write from an unmounting editor', '')).toBe(false);
    expect(readDraft('s', '/a')).toBeNull();
    claimDrafts('user-b'); // next sign-in lifts the block
    expect(writeDraft('s', '/a', 'y', '')).toBe(true);
  });
});

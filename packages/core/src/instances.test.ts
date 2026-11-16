import { describe, expect, it } from 'vitest';
import {
  excludedInstances,
  freeSlug,
  instanceState,
  javaFor,
  javaImage,
  parseMeta,
  patchMeta,
  SLUG_RE,
  slugify,
  validateNew,
} from './instances';

describe('instances model', () => {
  it('picks the Java a version needs', () => {
    expect(javaFor('1.21.4')).toBe(21);
    expect(javaFor('1.20.5')).toBe(21);
    expect(javaFor('1.20.4')).toBe(17);
    expect(javaFor('1.18.2')).toBe(17);
    expect(javaFor('1.17.1')).toBe(16);
    expect(javaFor('1.12.2')).toBe(8);
  });

  it('patches instance.json keeping unknown fields', () => {
    const out = JSON.parse(
      patchMeta('{"name":"A","software":"paper","version":"1.21.4","extra":1}', { name: 'B' }),
    );
    expect(out).toEqual({ name: 'B', software: 'paper', version: '1.21.4', extra: 1 });
    expect(JSON.parse(patchMeta('broken', { name: 'C' }))).toEqual({ name: 'C' });
  });

  it('slugifies names into valid folder names', () => {
    expect(slugify('My Survival World!')).toBe('my-survival-world');
    expect(slugify('Ünïcödé  test')).toBe('unicode-test');
    expect(slugify('a')).toBe('');
    expect(slugify('---')).toBe('');
    const long = slugify('x'.repeat(40));
    expect(long.length).toBe(31);
    expect(SLUG_RE.test(long)).toBe(true);
    expect(slugify(`${'a'.repeat(30)} b`)).toBe('a'.repeat(30));
  });

  it('parses instance.json defensively', () => {
    expect(parseMeta(null)).toBeNull();
    expect(parseMeta('not json')).toBeNull();
    expect(parseMeta('[]')).toBeNull();
    expect(parseMeta('null')).toBeNull();
    expect(parseMeta('{"software":"paper"}')).toBeNull();
    expect(parseMeta('{"software":"paper","version":"1.21.4","java":21.5,"build":7}')).toEqual({
      name: '',
      software: 'paper',
      version: '1.21.4',
      created: undefined,
      build: undefined,
      java: undefined,
      installed: undefined,
    });
    expect(
      parseMeta('{"name":"S","software":"paper","version":"1.21.4","java":21,"build":"232"}')?.java,
    ).toBe(21);
  });

  it('derives instance states', () => {
    const meta = { name: 'S', software: 'paper', version: '1.21.4', installed: 'x' };
    const ctx = { active: 'a', queued: null, serverInstalling: false };
    expect(instanceState({ slug: 'a', meta }, ctx)).toBe('active');
    expect(instanceState({ slug: 'b', meta }, ctx)).toBe('ready');
    expect(instanceState({ slug: 'b', meta: null }, ctx)).toBe('broken');
    expect(instanceState({ slug: 'b', meta: { ...meta, installed: undefined } }, ctx)).toBe('not-installed');
    expect(instanceState({ slug: 'b', meta }, { ...ctx, queued: 'b' })).toBe('queued');
    expect(instanceState({ slug: 'b', meta }, { ...ctx, queued: 'b', serverInstalling: true })).toBe(
      'installing',
    );
  });

  it('maps Java versions to yolks images (16 runs on 17)', () => {
    expect(javaImage(21)).toBe('ghcr.io/ptero-eggs/yolks:java_21');
    expect(javaImage(16)).toBe('ghcr.io/ptero-eggs/yolks:java_17');
  });

  it('validates the create form', () => {
    const ok = { name: 'Survival', slug: 'survival', software: 'paper', version: '1.21.4' };
    expect(validateNew(ok, [])).toBeNull();
    expect(validateNew({ ...ok, name: ' ' }, [])).toMatch(/name/);
    expect(validateNew(ok, ['survival'])).toMatch(/already exists/);
    expect(validateNew({ ...ok, slug: 'Bad Slug' }, [])).toMatch(/folder name/);
    expect(validateNew({ ...ok, software: 'forge' }, [])).toMatch(/software/);
    expect(validateNew({ ...ok, version: '../1' }, [])).toMatch(/version/);
    expect(validateNew({ ...ok, version: '26.1' }, [])).toBeNull();
  });
});

describe('excludedInstances', () => {
  it('recognises instance backups only', () => {
    expect(excludedInstances(['/instances/old/', '/instances/creative/'])).toEqual(['old', 'creative']);
    expect(excludedInstances([])).toBeNull();
    expect(excludedInstances(undefined)).toBeNull();
    expect(excludedInstances(['/instances/old/', '*.log'])).toBeNull();
    expect(excludedInstances(['/instances/Bad Name/'])).toBeNull();
    expect(excludedInstances(['/instances/old'])).toBeNull();
    // the active and queue markers are part of every instance backup
    expect(excludedInstances(['/instances/old/', '/.h0/active', '/.h0/install'])).toEqual(['old']);
    expect(excludedInstances(['/.h0/active', '/.h0/install'])).toEqual([]);
  });
});

describe('freeSlug', () => {
  it('slugifies and avoids taken names', () => {
    expect(freeSlug('Survival copy', [])).toBe('survival-copy');
    expect(freeSlug('Survival copy', ['survival-copy'])).toBe('survival-copy-2');
    expect(freeSlug('Survival copy', ['survival-copy', 'survival-copy-2'])).toBe('survival-copy-3');
    expect(freeSlug('x', [])).toBe('');
    const long = 'a'.repeat(31);
    expect(freeSlug(long, [long])).toBe(`${'a'.repeat(29)}-2`);
  });
});

import { describe, expect, it } from 'vitest';
import type { Listing } from './marketCatalog';
import { quickCompat } from './marketCompat';
import type { EngineTarget } from './marketEngine';

const l = (o: Partial<Listing> = {}): Listing => ({
  project_id: 'p',
  slug: 'p',
  title: 'P',
  description: '',
  author: 'a',
  downloads: 1,
  categories: ['paper', 'utility'],
  versions: ['1.21.4', '1.21.1'],
  ...o,
});
const t = (o: Partial<EngineTarget> = {}): EngineTarget => ({
  instance: null,
  name: 'survival',
  root: '/',
  software: 'paper',
  version: '1.21.4',
  active: true,
  ...o,
});

describe('quickCompat', () => {
  it('installs worlds on any software and compares only the Minecraft version', () => {
    expect(quickCompat(l({ categories: [] }), 'world', t({ software: 'fabric' }))).toMatchObject({
      tone: 'ok',
      action: 'install',
    });
    expect(quickCompat(l({ categories: [], versions: ['1.20.1'] }), 'world', t())).toMatchObject({
      tone: 'wn',
      text: 'Not marked for 1.21.4',
      action: 'install',
    });
    expect(quickCompat(l(), 'preset', t())).toMatchObject({ action: 'none' });
  });
  it('gives a verdict from loader tags and versions', () => {
    expect(quickCompat(l(), 'plugin', t())).toEqual({
      tone: 'ok',
      text: 'Works on 1.21.4',
      action: 'install',
    });
    expect(quickCompat(l({ categories: ['fabric'] }), 'mod', t())).toMatchObject({
      tone: 'no',
      action: 'none',
    });
    expect(quickCompat(l({ categories: ['fabric'] }), 'mod', t({ software: 'fabric' })).tone).toBe('ok');
    expect(quickCompat(l({ categories: ['velocity'] }), 'plugin', t()).text).toBe('Velocity only');
    expect(quickCompat(l({ versions: ['1.20.1'] }), 'plugin', t()).tone).toBe('wn');
    expect(quickCompat(l(), 'modpack', t()).action).toBe('setup');
    expect(quickCompat(l(), 'datapack', t({ software: 'vanilla' })).tone).toBe('ok');
    expect(quickCompat(l(), 'plugin', null).tone).toBe('wn');
  });
  it('never guesses: no versions or no target version is "not checked", a real check wins', () => {
    expect(quickCompat(l({ versions: [] }), 'plugin', t()).text).toBe('Not checked yet');
    expect(quickCompat(l(), 'plugin', t({ version: null })).text).toBe('Version unknown');
    expect(quickCompat(l(), 'plugin', t(), 'no')).toMatchObject({ tone: 'no', text: 'Not compatible' });
    expect(quickCompat(l({ versions: [] }), 'plugin', t(), 'ok').tone).toBe('ok');
  });
});

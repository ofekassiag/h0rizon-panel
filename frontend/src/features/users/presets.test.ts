import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRESETS } from './presets';

const known = new Set(
  readFileSync(join(__dirname, '../../../../research/server-permissions-1.2.9.txt'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#')),
);

describe('permission presets', () => {
  it('only use real Calagopus 1.2.9 permission keys', () => {
    for (const p of PRESETS) for (const k of p.perms) expect(known.has(k), `${p.id}: ${k}`).toBe(true);
  });
  it('never grant user management', () => {
    for (const p of PRESETS)
      expect(
        p.perms.some((k) => k.startsWith('subusers.')),
        p.id,
      ).toBe(false);
  });
});

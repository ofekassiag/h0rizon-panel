import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every permission literal passed to can() / `perm:` must be a real Calagopus 1.2.9 server permission,
 * from research/server-permissions-1.2.9.txt (extracted from shared/src/permissions.rs @ 550027d).
 * This caught singular group names (`file.read`) and guessed keys (`settings.unlock-install`).
 */
const KNOWN = new Set(
  readFileSync(join(__dirname, '../../../research/server-permissions-1.2.9.txt'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#')),
);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !n.includes('.test.') ? [p] : [];
  });
}

describe('permission names', () => {
  it('loads the 1.2.9 list', () => {
    expect(KNOWN.size).toBeGreaterThan(80);
    expect(KNOWN.has('files.read-content')).toBe(true);
  });

  it('every can()/perm: literal is a real Calagopus server permission', () => {
    const bad: string[] = [];
    for (const f of walk(join(__dirname, '..'))) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/(?:can\([^,()]+,\s*|perm:\s*)'([a-z-]+\.[a-z*-]+)'/g)) {
        const key = m[1] ?? '';
        const ok = key.endsWith('.*')
          ? [...KNOWN].some((k) => k.startsWith(key.slice(0, -1)))
          : KNOWN.has(key);
        if (!ok) bad.push(`${f.replace(/.*\/src\//, 'src/')}: ${key}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

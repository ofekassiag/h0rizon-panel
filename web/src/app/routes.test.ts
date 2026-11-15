import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routeTree } from './router';

// Paths Caddy sends to Calagopus or redirects to the classic panel (deploy/caddy/Caddyfile.current). An app route
// there would never load (v1 PITFALLS: History/Trash, /account).
const caddy = readFileSync(join(__dirname, '../../../deploy/caddy/Caddyfile.current'), 'utf8');
const reserved = [...caddy.matchAll(/@(?:calagopus|stock) path ([^\n]+)/g)].flatMap((m) =>
  (m[1] ?? '')
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/\/\*$/, '')),
);

type Node = { fullPath?: string; children?: unknown };
function paths(node: Node): string[] {
  const kids = node.children ?? [];
  const list = (Array.isArray(kids) ? kids : Object.values(kids as object)) as Node[];
  return [node.fullPath ?? '', ...list.flatMap((k) => paths(k))];
}

describe('routes', () => {
  it('reads the reserved paths from the Caddy copy', () => {
    expect(reserved).toEqual(expect.arrayContaining(['/api', '/admin', '/server', '/auth']));
  });
  it('never use a path Caddy sends elsewhere', () => {
    const bad = paths(routeTree as never).filter(
      (p) => p && p !== '/' && reserved.some((r) => p === r || p.startsWith(`${r}/`)),
    );
    expect(bad).toEqual([]);
  });
});

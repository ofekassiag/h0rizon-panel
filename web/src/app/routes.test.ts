import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRouter, routeTree } from './router';

// fullPath is only filled in once a router is built from the tree
makeRouter();

// Paths Caddy sends to Calagopus or redirects to the classic panel (deploy/caddy/Caddyfile.current). An app route
// there would never load (v1 PITFALLS: History/Trash, /account).
const caddy = readFileSync(join(__dirname, '../../../deploy/caddy/Caddyfile.current'), 'utf8');
const matcher = (name: string) =>
  [...caddy.matchAll(new RegExp(`@${name} path ([^\\n]+)`, 'g'))].flatMap((m) =>
    (m[1] ?? '')
      .trim()
      .split(/\s+/)
      .map((p) => p.replace(/\/\*$/, '')),
  );
const calagopus = matcher('calagopus');
const stock = matcher('stock');
const reserved = [...calagopus, ...stock];
// Classic-URL compatibility routes (router.tsx): they answer the stock panel's links. Since 2026-11-18 Caddy no
// longer redirects them (only /oobe stays in @stock), so they must not be in @stock again or Caddy would win.
const COMPAT = new Set([
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/login/checkpoint',
  '/auth/$',
  '/server/$',
  '/account/$',
  '/admin/$',
]);

type Node = { fullPath?: string; children?: unknown };
function paths(node: Node): string[] {
  const kids = node.children ?? [];
  const list = (Array.isArray(kids) ? kids : Object.values(kids as object)) as Node[];
  return [node.fullPath ?? '', ...list.flatMap((k) => paths(k))];
}

describe('routes', () => {
  it('sees the real route paths', () => {
    expect(paths(routeTree as never)).toEqual(expect.arrayContaining(['/login', '/servers/$id/files']));
  });
  it('reads the reserved paths from the Caddy copy', () => {
    expect(reserved).toEqual(expect.arrayContaining(['/api', '/oobe']));
    for (const p of ['/auth', '/account', '/admin', '/server']) expect(stock).not.toContain(p);
  });
  it('never use a path Caddy sends to Calagopus', () => {
    const bad = paths(routeTree as never).filter(
      (p) => p && p !== '/' && calagopus.some((r) => p === r || p.startsWith(`${r}/`)),
    );
    expect(bad).toEqual([]);
  });
  it('use classic panel paths only for the compatibility routes', () => {
    const bad = paths(routeTree as never).filter(
      (p) => p && !COMPAT.has(p) && stock.some((r) => p === r || p.startsWith(`${r}/`)),
    );
    expect(bad).toEqual([]);
    expect(paths(routeTree as never).filter((p) => COMPAT.has(p))).toHaveLength(COMPAT.size);
  });
});

import { describe, expect, it } from 'vitest';
import { makeRouter, routeTree } from './router';

// fullPath is only filled in once a router is built from the tree
makeRouter();

// Paths the panel backend (the Calagopus fork, upstream/) answers itself instead of the app: everything under /api,
// /openapi.json (upstream/backend/src/lib.rs:1343), the wings proxy (lib.rs:816) and the storage folders assets,
// avatars and publicdata (lib.rs:1018-1021). An app route there would never load (v1 PITFALLS: History/Trash,
// /account). Since the fork cutover (ADR 0009, 2026-11-21) Caddy sends every path to the backend, so this list is
// the backend's, no longer read from deploy/caddy/Caddyfile.current.
const calagopus = ['/api', '/openapi.json', '/wings-proxy', '/assets', '/avatars', '/publicdata'];
// Paths that leave the app for the classic panel: none since the cutover (old. only redirects to panel.).
const stock: string[] = [];
const reserved = [...calagopus, ...stock];
// Classic-URL compatibility routes (router.tsx): they answer the stock panel's links (old email links reach them
// through old.'s redirect), so nothing may send them elsewhere.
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
  it('keeps the classic paths with the app', () => {
    expect(reserved).toEqual(expect.arrayContaining(['/api', '/wings-proxy']));
    for (const p of ['/auth', '/account', '/admin', '/server']) expect(reserved).not.toContain(p);
  });
  it('never use a path the backend answers', () => {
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

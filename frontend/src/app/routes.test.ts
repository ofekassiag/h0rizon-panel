import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from './router';

/**
 * Caddy sends some panel.ofekassiag.com paths to the stock UI (deploy/caddy/Caddyfile.current, `@stock`).
 * An SPA route under one of them would work through in-app links but redirect away on reload.
 */
function stockMatchers(): string[] {
  const caddy = readFileSync(join(__dirname, '../../../deploy/caddy/Caddyfile.current'), 'utf8');
  const line = caddy.split('\n').find((l) => l.includes('@stock path'));
  if (!line) throw new Error('no @stock matcher in Caddyfile.current');
  return line.trim().split(/\s+/).slice(2);
}

function topPaths(rs: RouteObject[], base = ''): string[] {
  return rs.flatMap((r) => {
    const p = r.path ? `${base}/${r.path.replace(/^\//, '')}`.replace(/\/+/g, '/') : base;
    return [...(r.path ? [p] : []), ...(r.children ? topPaths(r.children, p) : [])];
  });
}

const matches = (m: string, p: string) =>
  m.endsWith('/*') ? p === m.slice(0, -2) || p.startsWith(m.slice(0, -1)) : p === m;

describe('SPA routes vs Caddy stock redirects', () => {
  it('no route is shadowed by a redirect to old.ofekassiag.com', () => {
    const stock = stockMatchers();
    expect(stock).toContain('/account');
    const clash = topPaths(routes).filter(
      (p) => p !== '/*' && stock.some((m) => matches(m, p.replace(/\/\*$/, ''))),
    );
    expect(clash).toEqual([]);
  });
});

/** Every in-app link to `/servers/${id}/<section>` must have a route (History and Trash once had none). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [readFileSync(p, 'utf8')] : [];
  });
}

describe('server links', () => {
  it('point at existing routes', () => {
    const paths = new Set(topPaths(routes));
    const sections = new Set<string>();
    for (const src of sources(join(__dirname, '..')))
      for (const m of src.matchAll(/(?<!client|h0rizon)\/servers\/\$\{[^}]+\}\/([a-z-]+)(?![\w])/g))
        sections.add(m[1] as string);
    expect([...sections]).toEqual(expect.arrayContaining(['history', 'trash']));
    const missing = [...sections].filter(
      (s) => !paths.has(`/servers/:id/${s}`) && !paths.has(`/servers/:id/${s}/*`),
    );
    expect(missing).toEqual([]);
  });
});

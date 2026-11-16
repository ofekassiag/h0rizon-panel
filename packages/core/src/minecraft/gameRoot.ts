// Where a server's game files live (server.properties, worlds, player lists, eula.txt, plugins, mods). Normal
// servers: `/`. Servers on the H0rizon egg with instances: the active instance's folder, named in `.h0/active` (the
// same file the launcher reads, not the `active` symlink, which only refreshes at boot). Ported from v1
// (features/instances/model.ts, gameRoot.tsx); see PITFALLS "Instances".
export const INSTANCES_ROOT = '/instances';
export const ACTIVE_FILE = '/.h0/active';
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

/** The H0rizon egg starts through `.h0/boot.sh`; nothing else runs instances. */
export function isMultiInstance(server: { startup?: string | null }): boolean {
  return !!server.startup && /(^|\s)(sh\s+)?\.h0\/boot\.sh\b/.test(server.startup);
}

/** The first line of a marker file, trimmed; null when empty or missing. */
export function trimLine(text: string | null | undefined): string | null {
  const l = (text ?? '').split(/\r?\n/)[0]?.trim() ?? '';
  return l || null;
}

/** The folder of the active instance from `.h0/active`, or null when none is valid. */
export function instanceRoot(active: string | null | undefined): string | null {
  const slug = trimLine(active);
  return slug && SLUG_RE.test(slug) ? `${INSTANCES_ROOT}/${slug}` : null;
}

/** `at('/instances/a', 'server.properties')` → `/instances/a/server.properties`; `at('/', 'x')` → `/x`. */
export function at(root: string, path: string): string {
  const p = path.replace(/^\/+/, '');
  return root === '/' ? `/${p}` : `${root.replace(/\/+$/, '')}/${p}`;
}

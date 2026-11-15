/** POSIX-style path helpers for server file paths (always rooted at "/", no trailing slash except root). */
export function normalize(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return `/${out.join('/')}`;
}

export function join(dir: string, name: string): string {
  return normalize(`${dir}/${name}`);
}

export function parent(p: string): string {
  return normalize(`${p}/..`);
}

export function basename(p: string): string {
  const n = normalize(p);
  return n === '/' ? '' : n.slice(n.lastIndexOf('/') + 1);
}

export function segments(p: string): { name: string; path: string }[] {
  const parts = normalize(p).split('/').filter(Boolean);
  return parts.map((name, i) => ({ name, path: `/${parts.slice(0, i + 1).join('/')}` }));
}

export function extension(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

const ARCHIVE = /\.(zip|tar|tgz|tar\.(gz|xz|bz2|zst|lz4|lz)|gz|xz|bz2|7z|rar)$/i;
export const isArchive = (name: string) => ARCHIVE.test(name);

/** Validates a single path segment for new names (no slashes, no traversal, no NUL). */
export function validateName(v: string): string | null {
  const s = v.trim();
  if (!s) return 'Enter a name.';
  if (s === '.' || s === '..') return 'That name is reserved.';
  if (/[/\\\0]/.test(s)) return 'Names cannot contain / or \\.';
  if (s.length > 255) return 'Names are limited to 255 characters.';
  return null;
}

/** Validates a relative or absolute destination path for moves. */
export function validatePath(v: string): string | null {
  const s = v.trim();
  if (!s) return 'Enter a path.';
  if (s.includes('\0')) return 'Invalid path.';
  if (normalize(s) === '/') return 'Choose a destination other than the root itself.';
  return null;
}

/** Path → URL path with each segment encoded ("/a b/x?y" → "/a%20b/x%3Fy"); "/" → "". For route URLs. */
export const urlPath = (p: string) => (p === '/' ? '' : p.split('/').map(encodeURIComponent).join('/'));

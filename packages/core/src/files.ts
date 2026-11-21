// Pure helpers for the file manager (design system FileManager): paths, the type badge, folder-first sorting,
// selection summaries and the storage split. No I/O here.
import type { components } from './api/schema';

export type Entry = components['schemas']['DirectoryEntry'];

/** Normalises to an absolute path without `.`/`..` segments, trailing slash or doubled slashes. */
export function norm(p: string): string {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return `/${out.join('/')}`;
}
export const join = (...parts: string[]) => norm(parts.join('/'));
export const parent = (p: string) => norm(`${norm(p)}/..`);
export const baseName = (p: string) => norm(p).split('/').pop() ?? '';

/** Path strip pieces: the root first, then each folder with its full path. */
export function crumbs(p: string, rootLabel = 'Files'): { label: string; path: string }[] {
  const n = norm(p);
  const parts = n.split('/').filter(Boolean);
  return [
    { label: rootLabel, path: '/' },
    ...parts.map((x, i) => ({ label: x, path: `/${parts.slice(0, i + 1).join('/')}` })),
  ];
}

/** A name Calagopus/Wings accepts for a new file or folder: no slashes, not `.`/`..`, no control characters. */
export function nameError(name: string): string | null {
  const v = name.trim();
  if (!v) return 'Enter a name.';
  if (v === '.' || v === '..') return 'That name is reserved.';
  if (/[/\\]/.test(v)) return 'Names can’t contain / or \\.';
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (/[\u0000-\u001f]/.test(v)) return 'Names can’t contain control characters.';
  if (v.length > 255) return 'Names can be at most 255 characters.';
  return null;
}

const BADGES: [RegExp, string, string][] = [
  [/\.ya?ml$/i, 'yml', 'Y'],
  [/\.json5?$/i, 'json', 'J'],
  [/\.(jar|zip|tar|gz|tgz|xz|7z|rar|bz2|zst)$/i, 'jar', 'A'],
  [/\.(properties|toml|ini|conf|cfg|env)$/i, 'prop', 'P'],
  [/\.(log|txt|md|csv|sk|mcfunction|sh|bat)$/i, 'log', 'T'],
];

/** The `.ft` badge (class and letter) for a file name; null for folders. */
export function badge(e: Pick<Entry, 'name' | 'directory'>): { cls: string; letter: string } | null {
  if (e.directory) return null;
  for (const [re, cls, letter] of BADGES)
    if (re.test(e.name)) return { cls, letter: letter === 'T' ? letterFor(e.name) : letter };
  return { cls: 'log', letter: (e.name.replace(/^\./, '')[0] ?? '?').toUpperCase() };
}
const letterFor = (name: string) => (/\.csv$/i.test(name) ? 'C' : /\.log$/i.test(name) ? 'L' : 'T');

export type SortKey = 'name' | 'size' | 'modified';
/** Folders first (always), then by the key; names compare naturally ("file2" before "file10"). */
export function sortEntries(list: Entry[], key: SortKey = 'name', dir: 1 | -1 = 1): Entry[] {
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return [...list].sort((a, b) => {
    if (a.directory !== b.directory) return a.directory ? -1 : 1;
    const by =
      key === 'size'
        ? a.size - b.size
        : key === 'modified'
          ? Date.parse(a.modified) - Date.parse(b.modified)
          : coll.compare(a.name, b.name);
    return (by || coll.compare(a.name, b.name)) * dir;
  });
}

/** Filter for "Filter in <folder>": every word must appear in the name. */
export function filterEntries(list: Entry[], q: string): Entry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((e) => words.every((w) => e.name.toLowerCase().includes(w)));
}

export function summary(list: Entry[]): { folders: number; files: number; bytes: number } {
  let folders = 0;
  let files = 0;
  let bytes = 0;
  for (const e of list) {
    if (e.directory) folders++;
    else {
      files++;
      bytes += e.size;
    }
  }
  return { folders, files, bytes };
}

/** Opens in the text editor: Wings says it is editable, and it is under the size the editor handles well. */
export const EDIT_MAX = 4 * 1024 * 1024;
export const canEdit = (e: Entry) => e.file && e.editable && e.size <= EDIT_MAX;
/** A SQLite database by mime or name, as the stock frontend decides (lib/files/files.ts isSqliteDatabase). */
export const isSqlite = (e: Pick<Entry, 'name' | 'mime' | 'file'>) =>
  e.file &&
  (['application/vnd.sqlite3', 'application/x-sqlite3'].includes(e.mime) ||
    ['.db', '.db3', '.sqlite', '.sqlite3'].some((x) => e.name.endsWith(x)));

/** The four storage kinds of the Storage card, from the top-level folder sizes. Neutral shades only (README). */
export type Kind = 'worlds' | 'plugins' | 'logs' | 'other';
export function kindOf(top: string, worldDirs: ReadonlySet<string> = new Set()): Kind {
  const n = top.toLowerCase();
  if (worldDirs.has(top) || /^world(_nether|_the_end)?$/.test(n) || n.startsWith('world')) return 'worlds';
  if (n === 'plugins' || n === 'mods' || n === 'config' || n === 'datapacks') return 'plugins';
  if (n === 'logs' || n === 'crash-reports' || n === 'debug') return 'logs';
  return 'other';
}
export function storageSplit(
  children: { name: string; size: number }[],
  rootFiles = 0,
): Record<Kind, number> {
  const out: Record<Kind, number> = { worlds: 0, plugins: 0, logs: 0, other: rootFiles };
  for (const c of children) out[kindOf(c.name)] += c.size;
  return out;
}

/**
 * A file activity event as one line ("edited config.yml", in "plugins/Essentials"), from Calagopus' payloads
 * [Verified: backend files/{write,rename,delete,create_directory,compress}.rs, 1.2.9]: write {file}, rename
 * {directory, files:[{from,to}]}, delete/trash {directory, files}, create-directory {directory, name},
 * compress {directory, name, files}. Uploads are logged by Wings with a {file}/{files} payload [Unverified].
 */
export interface FileEvent {
  verb: string;
  what: string;
  where: string;
  /** Paths this event wrote (for "who changed it last"). */
  wrote: string[];
}
const VERBS: Record<string, string> = {
  write: 'edited',
  rename: 'renamed',
  delete: 'deleted',
  trash: 'deleted',
  'create-directory': 'created',
  compress: 'archived',
  decompress: 'unpacked',
  upload: 'uploaded',
  uploaded: 'uploaded',
  pull: 'downloaded',
  copy: 'copied',
};
export function fileEvent(event: string, data: unknown): FileEvent | null {
  const m = /^server:file\.([a-z-]+)$/.exec(event);
  if (!m) return null;
  const kind = m[1] ?? '';
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const dir = typeof d.directory === 'string' ? norm(d.directory) : null;
  const list = Array.isArray(d.files) ? d.files : [];
  const names: string[] = list.map((f) =>
    typeof f === 'string'
      ? f
      : f && typeof f === 'object' && 'to' in f
        ? String((f as { to: unknown }).to)
        : '',
  );
  let paths: string[] = [];
  if (typeof d.file === 'string') paths = [norm(d.file)];
  else if (dir && typeof d.name === 'string' && !list.length) paths = [join(dir, d.name)];
  else if (dir) paths = names.filter(Boolean).map((n) => join(dir, n));
  const first = paths[0] ?? '';
  const what =
    paths.length > 1
      ? `${paths.length} ${kind === 'create-directory' ? 'folders' : 'files'}`
      : baseName(first) || 'files';
  const folder = paths.length ? parent(first) : (dir ?? '/');
  const writes =
    kind === 'write' || kind === 'rename' || kind === 'upload' || kind === 'uploaded' || kind === 'compress';
  return {
    verb: VERBS[kind] ?? kind.replace(/-/g, ' '),
    what: kind === 'compress' && typeof d.name === 'string' ? `${what} into ${d.name}` : what,
    where: folder === '/' ? '/' : folder.slice(1),
    wrote: writes
      ? kind === 'compress' && dir && typeof d.name === 'string'
        ? [join(dir, d.name)]
        : paths
      : [],
  };
}

/** Plugins or mods in a listing: the `.jar` files at its top level (disabled `.jar.disabled` ones don't count). */
export function jarCount(list: readonly Pick<Entry, 'name' | 'file'>[]): number {
  return list.filter((e) => e.file && /\.jar$/i.test(e.name)).length;
}

/** "14 plugins · 412 MB": the count, then the size when known. */
export function countLine(n: number | null, one: string, many: string, size: string | null): string | null {
  const c = n === null ? null : `${n} ${n === 1 ? one : many}`;
  return [c, size].filter(Boolean).join(' · ') || null;
}

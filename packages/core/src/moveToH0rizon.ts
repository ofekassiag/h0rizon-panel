// "Move to H0rizon" (plan §1.3, owner decision 2026-11-18): an existing Minecraft server on a stock egg moves to the
// H0rizon egg. Its root files go into `instances/main/` (core files/rename), the jar becomes `server.jar` (the
// instance launcher runs that name), and a record of every rename is kept in `instances/main/.h0/moved.json` so the
// move can be undone exactly: switch the egg back and rename each file back. Nothing is ever deleted.
// Pure logic here; the flow (backup, stop, rename, egg switch, rule-7 reinstall) is web/src/features/admin/move.ts.
import { ACTIVE_FILE, INSTANCES_ROOT } from './minecraft/gameRoot';

/** The instance a moved server's files land in. */
export const MOVE_SLUG = 'main';
export const MOVE_DIR = `${INSTANCES_ROOT}/${MOVE_SLUG}`;
export const MOVE_RECORD = `${MOVE_DIR}/.h0/moved.json`;
export { ACTIVE_FILE };

/**
 * Servers the panel never moves by itself. "Halevi" is the owner's real server (CLAUDE.md rule 1, plan §1.4): moving
 * it is the owner's call on the day, by hand, after a fresh backup.
 */
export const NEVER_MOVE = ['a4ed0a21'] as const;
export const isNeverMove = (uuid: string) => NEVER_MOVE.some((p) => uuid.startsWith(p));

/** Root entries that stay where they are: the H0rizon folders themselves. */
const KEEP_AT_ROOT = new Set(['.h0', 'instances']);

export interface RootEntry {
  name: string;
  directory: boolean;
  file?: boolean;
  symlink?: boolean;
}
export interface Rename {
  from: string;
  to: string;
}
export interface MovePlan {
  /** renames relative to `/` */
  moves: Rename[];
  /** the jar that becomes `server.jar` (its name before the move), null when none was found */
  jar: string | null;
  /** why the server can't be moved as it is, in plain words */
  problem: string | null;
}

/** The jar the server starts: the egg's jar variable when that file exists, else the only `.jar` at the root. */
export function pickJar(entries: readonly RootEntry[], jarVar: string | null | undefined): string | null {
  const jars = entries.filter((e) => !e.directory && /\.jar$/i.test(e.name)).map((e) => e.name);
  const v = (jarVar ?? '').trim().replace(/^\.?\//, '');
  if (v && jars.includes(v)) return v;
  if (jars.includes('server.jar')) return 'server.jar';
  return jars.length === 1 ? (jars[0] ?? null) : null;
}

/** Which root entries move into `instances/main/`, and whether the server can move at all. */
export function planMove(entries: readonly RootEntry[], jarVar?: string | null): MovePlan {
  const names = new Set(entries.map((e) => e.name));
  if (names.has('instances'))
    return {
      moves: [],
      jar: null,
      problem: 'This server already has an instances folder. Rename or remove it first.',
    };
  const jar = pickJar(entries, jarVar);
  if (!jar)
    return {
      moves: [],
      jar: null,
      problem:
        'No server jar was found at the top of its files (Forge and NeoForge often start from run.sh instead). Make a new server for it, or move it by hand.',
    };
  if (jar !== 'server.jar' && names.has('server.jar'))
    return {
      moves: [],
      jar,
      problem: `Both ${jar} and server.jar are there. Rename one of them first.`,
    };
  const moves = entries
    .filter((e) => !KEEP_AT_ROOT.has(e.name))
    .map((e) => ({ from: e.name, to: `instances/${MOVE_SLUG}/${e.name === jar ? 'server.jar' : e.name}` }));
  return { moves, jar, problem: null };
}

/** What the server ran on before the move: enough to switch it back. */
export interface MoveRecord {
  version: 1;
  moved: string;
  /** set when the move was undone */
  undone?: string;
  from: { egg_uuid: string; egg_name: string; startup: string; image: string };
  files: Rename[];
}

export function moveRecord(
  from: MoveRecord['from'],
  files: readonly Rename[],
  now = new Date().toISOString(),
): string {
  const r: MoveRecord = { version: 1, moved: now, from, files: [...files] };
  return `${JSON.stringify(r, null, 2)}\n`;
}

export function parseMoveRecord(text: string | null | undefined): MoveRecord | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Partial<MoveRecord>;
    const f = v?.from;
    if (v?.version !== 1 || !f || typeof f.egg_uuid !== 'string' || !Array.isArray(v.files)) return null;
    const files = v.files.filter(
      (x): x is Rename =>
        !!x &&
        typeof x.from === 'string' &&
        typeof x.to === 'string' &&
        safeName(x.from) &&
        x.to.startsWith(`instances/${MOVE_SLUG}/`) &&
        !x.to.includes('..'),
    );
    return {
      version: 1,
      moved: String(v.moved ?? ''),
      undone: typeof v.undone === 'string' ? v.undone : undefined,
      from: {
        egg_uuid: f.egg_uuid,
        egg_name: String(f.egg_name ?? ''),
        startup: String(f.startup ?? ''),
        image: String(f.image ?? ''),
      },
      files,
    };
  } catch {
    return null;
  }
}

/** One plain root entry name (no slashes, no `.`/`..`): a record never renames anything outside the root. */
const safeName = (n: string) => !!n && n !== '.' && n !== '..' && !n.includes('/') && !n.includes('\\');

/** The renames that undo a move, `to` → `from`, both relative to `/`. */
export const undoMoves = (r: MoveRecord): Rename[] => r.files.map((f) => ({ from: f.to, to: f.from }));

/** The H0rizon egg's image for a Java version (its images are yolks java_8…java_25), or null. */
export function imageForJava(images: readonly string[], java: number): string | null {
  const want = java === 16 ? 17 : java;
  const n = (i: string) => Number(/java[_:-]?(\d+)/i.exec(i)?.[1] ?? 0);
  return images.find((i) => n(i) === want) ?? null;
}

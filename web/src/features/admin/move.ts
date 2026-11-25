// Admin "Move to H0rizon" (plan §1.3) and its undo, on core routes only [Verified: openapi 1.2.9; panel
// routes/api/admin/servers/_server_/mod.rs PATCH (egg_uuid, startup and image are separate fields: switching the egg
// alone keeps the old startup and image, so all three are sent), wings files/rename.rs (renames create missing parent
// folders when the caller may create files, and skip what fails, so the result is checked by listing again)].
// Order: stop → full backup (waits for it) → write the undo record → rename the root files into instances/main/ →
// instance description, start.sh and .h0/active → switch egg, startup and image → one reinstall with
// truncate_directory:false (rule 7) so the egg writes .h0/boot.sh (nothing is queued, so it installs nothing).
// Undo: switch egg, startup and image back, rename every recorded file back. Nothing is deleted either way.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { javaFor, javaOfImage, metaPath, patchMeta } from '@h0/core/instances';
import { isH0Egg, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { detectSoftware } from '@h0/core/minecraft/software';
import {
  ACTIVE_FILE,
  imageForJava,
  isNeverMove,
  MOVE_DIR,
  MOVE_RECORD,
  MOVE_SLUG,
  type MoveRecord,
  moveRecord,
  parseMoveRecord,
  planMove,
  undoMoves,
} from '@h0/core/moveToH0rizon';
import { listAll } from '@/features/files/queries';
import { startScript, waitForState } from '@/features/instances/api';
import { readText, writeText } from '@/features/server/queries';
import { all } from './api';

export interface H0Egg {
  uuid: string;
  name: string;
  startup: string;
  images: string[];
}

/** The imported H0rizon egg (by its launcher, whatever it's called), with its startup command and Java images; null when it isn't imported. */
export async function findH0Egg(): Promise<H0Egg | null> {
  const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
  for (const n of nests) {
    const eggs = await all<{ uuid: string; name: string; startup_commands?: Record<string, string> }>(
      `/api/admin/nests/${n.uuid}/eggs`,
      'eggs',
    ).catch(() => []);
    const e = eggs.find(isH0Egg);
    if (!e) continue;
    const d = (await unwrap(
      api.GET('/api/admin/nests/{nest}/eggs/{egg}', { params: { path: { nest: n.uuid, egg: e.uuid } } }),
    )) as unknown as {
      egg: { startup_commands: Record<string, string>; docker_images: Record<string, string> };
    };
    return {
      uuid: e.uuid,
      name: e.name,
      startup: Object.values(d.egg.startup_commands)[0] ?? 'sh .h0/boot.sh',
      images: Object.values(d.egg.docker_images),
    };
  }
  return null;
}

/** On the H0rizon egg already (by egg or by its launcher). */
export const onH0 = (s: Pick<AdminServer, 'startup' | 'egg'>) => isMultiInstance(s) || isH0Egg(s.egg ?? {});

/** Why this server can't be moved from the list, or null. Files are checked when the move starts. */
export function cannotMove(s: AdminServer): string | null {
  if (isNeverMove(s.uuid)) return 'The owner moves this server by hand.';
  if (onH0(s)) return 'It already runs any software.';
  if (s.is_transferring) return 'It’s being transferred.';
  if (s.status === 'installing' || s.status === 'restoring_backup') return 'It’s busy installing.';
  return null;
}

export interface Waits {
  stop: number;
  backup: number;
  poll: number;
}
const WAITS: Waits = { stop: 120_000, backup: 60 * 60_000, poll: 3000 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const P = (id: string) => ({ path: { server: id } });

interface Var {
  env_variable: string;
  value: string | null;
  default_value?: string | null;
}

async function adminVars(uuid: string): Promise<Var[]> {
  const r = await api.GET('/api/admin/servers/{server}/variables', { params: P(uuid) } as never);
  if (!r.response.ok) return [];
  return (r.data as unknown as { variables: Var[] }).variables ?? [];
}
const varOf = (vars: Var[], names: string[]) => {
  const v = vars.find((x) => names.includes(x.env_variable));
  return v ? (v.value ?? v.default_value ?? null) : null;
};

async function state(id: string): Promise<string> {
  const r = await unwrap(api.GET('/api/client/servers/{server}/resources', { params: P(id) }));
  return (r as unknown as { resources: { state: string } }).resources.state;
}

async function stop(id: string, onStep: (s: string) => void, w: Waits): Promise<boolean> {
  if ((await state(id)) === 'offline') return false;
  onStep('Stopping the server…');
  await unwrap(api.POST('/api/client/servers/{server}/power', { params: P(id), body: { action: 'stop' } }));
  await waitForState(id, 'offline', w.stop, w.poll);
  return true;
}

/** A full backup, waited for: the move only starts once it's safely done. */
async function backup(id: string, onStep: (s: string) => void, w: Waits) {
  onStep('Backing up first…');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const r = (await unwrap(
    api.POST('/api/client/servers/{server}/backups', {
      params: P(id),
      body: { name: `Before Move to H0rizon ${stamp}`, ignored_files: [] } as never,
    }),
  )) as unknown as { backup: { uuid: string } };
  const end = Date.now() + w.backup;
  for (;;) {
    const b = (await unwrap(
      api.GET('/api/client/servers/{server}/backups/{backup}', {
        params: { path: { server: id, backup: r.backup.uuid } },
      }),
    )) as unknown as { backup: { completed?: string | null; is_successful: boolean } };
    if (b.backup.completed) {
      if (!b.backup.is_successful) throw new Error('The backup failed, so nothing was moved.');
      return;
    }
    if (Date.now() >= end) throw new Error('The backup is taking too long, so nothing was moved.');
    await sleep(w.poll);
  }
}

async function patchServer(uuid: string, body: { egg_uuid: string; startup: string; image: string }) {
  await unwrap(api.PATCH('/api/admin/servers/{server}', { params: P(uuid), body } as never));
}

async function rename(id: string, list: { from: string; to: string }[]) {
  if (!list.length) return;
  await unwrap(
    api.PUT('/api/client/servers/{server}/files/rename', { params: P(id), body: { root: '/', files: list } }),
  );
}

export interface MoveResult {
  software: string;
  version: string;
  java: number;
  moved: number;
}

/**
 * Moves one stock-egg Minecraft server onto the H0rizon egg. Throws in plain words when it can't; a failure after the
 * renames leaves the undo record, so "Move back" puts everything back.
 */
export async function moveToH0rizon(
  s: AdminServer,
  egg: H0Egg,
  o: { onStep: (t: string) => void; waits?: Waits },
): Promise<MoveResult> {
  const why = cannotMove(s);
  if (why) throw new Error(why);
  const w = o.waits ?? WAITS;
  const id = s.uuid;
  o.onStep('Checking its files…');
  const vars = await adminVars(id);
  const jarVar = varOf(vars, ['SERVER_JARFILE', 'JARFILE', 'SERVER_JAR']);
  const root = (await listAll(id, '/')).entries;
  const plan = planMove(root, jarVar);
  if (plan.problem) throw new Error(plan.problem);
  const det = detectSoftware({ jar: plan.jar, eggName: s.egg.name });
  const verVar = varOf(vars, ['MINECRAFT_VERSION', 'MC_VERSION', 'VERSION']);
  const version = verVar && verVar !== 'latest' && /^\d/.test(verVar) ? verVar : (det.mc ?? '');
  const java = javaOfImage(s.image) || (version ? javaFor(version) : 21);
  const image = imageForJava(egg.images, java) ?? s.image;
  const wasRunning = await stop(id, o.onStep, w);
  await backup(id, o.onStep, w);
  // the undo record first: whatever happens next, Move back knows what to rename
  await writeText(
    id,
    MOVE_RECORD,
    moveRecord(
      { egg_uuid: s.egg.uuid, egg_name: s.egg.name, startup: s.startup, image: s.image },
      plan.moves,
    ),
  );
  o.onStep(`Moving ${plan.moves.length} files and folders into an instance…`);
  await rename(id, plan.moves);
  const left = new Set((await listAll(id, '/')).entries.map((e) => e.name));
  const stuck = plan.moves.filter((m) => left.has(m.from)).map((m) => m.from);
  if (stuck.length)
    throw new Error(
      `Some files didn’t move (${stuck.slice(0, 3).join(', ')}${stuck.length > 3 ? '…' : ''}). Nothing was switched; Move back puts the rest back.`,
    );
  o.onStep('Setting up the instance…');
  const now = new Date().toISOString();
  const software = det.id ?? 'unknown';
  await writeText(
    id,
    metaPath(MOVE_SLUG),
    patchMeta(null, {
      name: s.name.slice(0, 40) || 'Main',
      software,
      version,
      java,
      created: now,
      installed: now,
      activated: now,
      origin: 'moved',
    }),
  );
  await writeText(id, `${MOVE_DIR}/.h0/start.sh`, startScript(software, version || 'unknown', java));
  await writeText(id, ACTIVE_FILE, `${MOVE_SLUG}\n`);
  o.onStep('Switching it to H0rizon…');
  await patchServer(id, { egg_uuid: egg.uuid, startup: egg.startup, image });
  o.onStep('Writing the launcher…');
  // rule 7: never truncate; with nothing queued the installer only writes .h0/boot.sh
  await unwrap(
    api.POST('/api/client/servers/{server}/settings/install', {
      params: P(id),
      body: { truncate_directory: false, start_on_completion: wasRunning },
    }),
  );
  return { software, version, java, moved: plan.moves.length };
}

/** The undo record of a moved server, or null when it was never moved by the panel (or was moved back). */
export async function readMoveRecord(id: string): Promise<MoveRecord | null> {
  const r = parseMoveRecord(await readText(id, MOVE_RECORD));
  return r && !r.undone ? r : null;
}

/** Undoes a move: the old egg, startup and image, and every file renamed back to the root. Deletes nothing. */
export async function moveBack(
  s: AdminServer,
  o: { onStep: (t: string) => void; waits?: Waits },
): Promise<{ restored: number }> {
  const w = o.waits ?? WAITS;
  const id = s.uuid;
  const text = await readText(id, MOVE_RECORD);
  const r = parseMoveRecord(text);
  if (!r || r.undone) throw new Error('There’s no move to undo on this server.');
  await stop(id, o.onStep, w);
  if (s.egg.uuid !== r.from.egg_uuid) {
    o.onStep('Switching it back…');
    await patchServer(id, { egg_uuid: r.from.egg_uuid, startup: r.from.startup, image: r.from.image });
  }
  o.onStep('Moving the files back…');
  const inside = new Set((await listAll(id, MOVE_DIR)).entries.map((e) => e.name));
  const back = undoMoves(r).filter((m) => inside.has(m.from.replace(`instances/${MOVE_SLUG}/`, '')));
  await rename(id, back);
  await writeText(id, MOVE_RECORD, patchMeta(text, { undone: new Date().toISOString() } as never));
  return { restored: back.length };
}

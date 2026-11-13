import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { createStore, type StoreApi, useStore } from 'zustand';
import { ServerAnnouncements } from '@/components/shell/Announcements';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { lockReason } from '@/components/ui/Status';
import { api, unwrap } from '@/lib/api/client';
import { useSetupState } from '@/lib/api/h0rizon';
import { qk, useServer } from '@/lib/api/queries';
import type { PowerState, ResourceUsage } from '@/lib/api/types';
import { notify } from '@/lib/notify';
import { can } from '@/lib/permissions';
import { ServerSocket, type SocketState, structuredArg } from '@/lib/ws/ServerSocket';
import { toast, toastError } from '@/stores/toast';
import { pendingOperations, reportOperation, touchOperation } from './operations';
import { SetupGate } from './SetupGate';

export const MAX_LINES = 2000;

export interface ConsoleLine {
  id: number;
  text: string;
  sys?: boolean;
}

interface ConsoleState {
  lines: ConsoleLine[];
  conn: SocketState;
  connError: string | null;
  nextRetryMs: number | null;
  power: PowerState | null;
  stats: ResourceUsage | null;
  socket: ServerSocket | null;
  /** In-flight backup creation progress by backup uuid (WS `backup progress`). */
  backupProgress: Record<string, { done: number; total: number }>;
  /** Restore progress while `backup restore` runs (WS), null when idle. */
  restore: { done: number; total: number } | null;
  /** Install progress (WS `install progress`; `total` 100 means a percentage), null when idle. */
  install: { progress: number; total: number; label?: string | null } | null;
  /** Transfer progress (WS `transfer progress`), null when idle. */
  transfer: { done: number; total: number; files: number } | null;
  /** Live schedule runs by schedule uuid (WS `schedule started/step status/step error/completed`). */
  scheduleRuns: Record<string, { step: string | null; errors: Record<string, string> }>;
  /** Background file operations by uuid (WS `operation progress`; removed on completed/error/aborted). */
  fileOps: Record<string, FileOp>;
  /** Recent live stats for the console sparklines (oldest first, at most SAMPLE_MAX). */
  samples: { cpu: number; mem: number }[];
  push: (text: string, sys?: boolean) => void;
  clear: () => void;
}

let lineSeq = 0;
/** ~2 minutes of live stats at Wings' usual interval. */
export const SAMPLE_MAX = 60;

/** One running Wings file operation (snake_case payload, per stock serverFileOperationSchema @ 1.2.9). */
export type FileOp = { type: string; label: string; done: number; total: number; files?: number };
const OP_VERBS: Record<string, string> = {
  compress: 'Compressing',
  decompress: 'Extracting',
  pull: 'Downloading',
  copy: 'Copying',
  copy_many: 'Copying',
  copy_remote: 'Copying to another server',
  export_backup: 'Exporting backup',
};
/** `serverId`: this server, so a copy_remote arriving here reads as incoming (stock checks destinationServer). */
export function parseFileOp(raw: unknown, serverId?: string): FileOp | null {
  try {
    const d = structuredArg<Record<string, unknown>>(raw);
    const type = String(d.type ?? '');
    const target =
      typeof d.path === 'string' && type !== 'pull' && type !== 'export_backup'
        ? d.path
        : typeof d.destination_path === 'string'
          ? d.destination_path
          : '';
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const incoming = type === 'copy_remote' && !!serverId && d.destination_server === serverId;
    return {
      type,
      label: incoming
        ? `Receiving files from another server${typeof d.destination_path === 'string' ? ` into ${d.destination_path}` : ''}`
        : `${OP_VERBS[type] ?? 'Working on'}${target ? ` ${target}` : ''}`,
      done: n(d.bytes_processed),
      total: n(d.bytes_total),
      files: typeof d.files_processed === 'number' ? d.files_processed : undefined,
    };
  } catch {
    return null;
  }
}

function makeStore() {
  return createStore<ConsoleState>((set) => ({
    lines: [],
    conn: 'idle',
    connError: null,
    nextRetryMs: null,
    power: null,
    stats: null,
    socket: null,
    backupProgress: {},
    restore: null,
    install: null,
    transfer: null,
    scheduleRuns: {},
    fileOps: {},
    samples: [],
    push: (text, sys) =>
      set((s) => {
        const add = text.split('\n').map((t) => ({ id: ++lineSeq, text: t, sys }));
        const lines =
          s.lines.length + add.length > MAX_LINES
            ? [...s.lines, ...add].slice(-MAX_LINES)
            : [...s.lines, ...add];
        return { lines };
      }),
    clear: () => set({ lines: [] }),
  }));
}

const Ctx = createContext<StoreApi<ConsoleState> | null>(null);
/** Inert store used outside a server route (e.g. tests, global pages): always idle, no socket. */
const detached = makeStore();

export function useConsole<T>(sel: (s: ConsoleState) => T): T {
  return useStore(useContext(Ctx) ?? detached, sel);
}

/** The store itself, for one-off reads (e.g. saving the log) without subscribing to every line. */
export function useConsoleStore(): StoreApi<ConsoleState> {
  return useContext(Ctx) ?? detached;
}

/** Hidden for longer than this → close the socket; reconnect when the tab is visible again. */
const HIDDEN_CLOSE_MS = 5 * 60_000;

/**
 * One Wings socket per open server, shared by every server page (console, overview, later install/backups).
 * Live `stats` are also written into the TanStack Query cache so rail/overview update without polling.
 */
export function ServerSocketProvider({ id, children }: { id: string; children: ReactNode }) {
  const qc = useQueryClient();
  const server = useServer(id);
  const [store] = useState(makeStore);
  const suspended = server.data?.is_suspended ?? false;
  // data, not isSuccess: a failed background refetch keeps the data and must not tear the console down
  const ready = !!server.data;
  useEffect(() => {
    if (!ready || suspended) return;
    const nameOf = () => qc.getQueryData<{ name?: string }>(qk.server(id))?.name ?? 'Server';
    const s = store.getState();
    s.clear();
    const sock = new ServerSocket({
      fetchToken: () =>
        unwrap(api.GET('/api/client/servers/{server}/websocket', { params: { path: { server: id } } })),
    });
    store.setState({ socket: sock });

    // 'auth success' also fires after each token refresh on the same socket; only the first one per
    // connection should reset the buffer and replay history.
    let authed = false;
    const dropOpEntry = (op: string) =>
      store.setState((st) => {
        if (!(op in st.fileOps)) return st;
        const { [op]: _, ...rest } = st.fileOps;
        return { fileOps: rest };
      });
    /** uuids that finished on this connection: a late `operation progress` must not resurrect them (stock does the same) */
    const finishedOps = new Set<string>();
    const dropOp = (op: string) => {
      finishedOps.add(op);
      dropOpEntry(op);
    };
    /** Notifications on power changes, from `status` and `stats` alike (whichever reports first). */
    let lastPower: PowerState | null = null;
    const powerSeen = (power: PowerState) => {
      const before = lastPower;
      lastPower = power;
      if (before === 'running' && (power === 'offline' || power === 'stopping'))
        notify(`${nameOf()} stopped`, 'The server is no longer running.', `power-${id}`);
      else if (before === 'starting' && power === 'running')
        notify(`${nameOf()} is online`, 'The server finished starting.', `power-${id}`);
    };
    const offs = [
      sock.on('__state', (st) => {
        if (st !== 'live') authed = false;
        store.setState({ conn: st as SocketState, connError: sock.error, nextRetryMs: sock.nextRetryMs });
      }),
      sock.on('auth success', () => {
        if (authed) return;
        authed = true;
        store.getState().clear();
        finishedOps.clear();
        store.setState({ fileOps: {} }); // a new connection; running ops re-report via progress
        sock.send('send logs');
        sock.send('send stats');
      }),
      sock.on('console output', (l) => store.getState().push(String(l))),
      sock.on('install output', (l) => store.getState().push(String(l))),
      sock.on('daemon message', (l) => store.getState().push(String(l), true)),
      sock.on('daemon error', (l) => store.getState().push(`Daemon error: ${String(l)}`, true)),
      sock.on('install completed', (ok) => {
        store.setState({ install: null });
        const success = String(ok) === 'true'; // as stock useServerInstallSocket
        notify(
          success ? `${nameOf()} is installed` : `${nameOf()}: install failed`,
          success ? 'The server is ready to start.' : 'Check the console for the error.',
          `install-${id}`,
        );
        store.getState().push(success ? 'Installation completed.' : 'Installation failed.', true);
        void qc.invalidateQueries({ queryKey: qk.server(id) });
      }),
      sock.on('install started', () => {
        store.setState({ install: null });
        void qc.invalidateQueries({ queryKey: qk.server(id) });
      }),
      sock.on('install progress', (raw) => {
        try {
          const p = structuredArg<{ progress: number; total: number; label?: string | null }>(raw);
          if (Number.isFinite(p.progress) && Number.isFinite(p.total)) store.setState({ install: p });
        } catch {
          /* malformed */
        }
      }),
      sock.on('transfer progress', (raw) => {
        try {
          const p = structuredArg<{
            archive_bytes_processed: number;
            bytes_total: number;
            files_processed: number;
          }>(raw);
          store.setState({
            transfer: { done: p.archive_bytes_processed, total: p.bytes_total, files: p.files_processed },
          });
        } catch {
          /* malformed */
        }
      }),
      sock.on('transfer status', () => {
        store.setState({ transfer: null });
        void qc.invalidateQueries({ queryKey: qk.server(id) });
      }),
      sock.on('status', (st) => {
        const power = String(st) as PowerState;
        powerSeen(power);
        store.setState({ power });
        store.getState().push(`Server marked as ${power}.`, true);
        qc.setQueryData<ResourceUsage>(qk.resources(id), (old) => (old ? { ...old, state: power } : old));
      }),
      sock.on('operation progress', (op, raw) => {
        touchOperation(String(op));
        const parsed = finishedOps.has(String(op)) ? null : parseFileOp(raw, id);
        if (parsed) store.setState((st) => ({ fileOps: { ...st.fileOps, [String(op)]: parsed } }));
      }),
      sock.on('operation completed', (op) => {
        dropOp(String(op));
        reportOperation(String(op), { ok: true });
        void qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
      }),
      sock.on('operation error', (op, msg) => {
        dropOp(String(op));
        reportOperation(String(op), { ok: false, error: String(msg ?? 'File operation failed') });
        store.getState().push(`File operation failed: ${String(msg ?? '')}`, true);
      }),
      sock.on('operation aborted', (op) => {
        dropOp(String(op));
        reportOperation(String(op), { ok: false, error: 'The operation was cancelled.' });
        void qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
      }),
      // backups (payloads per panel pages/server/hooks/useServerBackupSocket.ts @ release-1.2.9)
      sock.on('backup progress', (uuid, raw) => {
        try {
          const p = structuredArg<{ bytes_processed: number; bytes_total: number }>(raw);
          store.setState((st) => ({
            backupProgress: {
              ...st.backupProgress,
              [String(uuid)]: { done: p.bytes_processed, total: p.bytes_total },
            },
          }));
        } catch {
          /* malformed */
        }
      }),
      sock.on('backup completed', (uuid, raw) => {
        store.setState((st) => {
          const { [String(uuid)]: _, ...rest } = st.backupProgress;
          return { backupProgress: rest };
        });
        try {
          const r = structuredArg<{ successful: boolean }>(raw);
          if (r.successful) toast('Backup completed');
          else toastError('Backup failed');
          notify(
            r.successful ? `${nameOf()}: backup completed` : `${nameOf()}: backup failed`,
            r.successful ? 'Your backup is ready.' : 'Open Backups for details.',
            `backup-${id}`,
          );
        } catch {
          /* malformed */
        }
        void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] });
      }),
      sock.on('backup deleted', () => void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] })),
      sock.on('backup restore started', () => {
        store.setState({ restore: { done: 0, total: 0 } });
        void qc.invalidateQueries({ queryKey: qk.server(id) });
      }),
      sock.on('backup restore progress', (raw) => {
        try {
          const p = structuredArg<{ bytes_processed: number; bytes_total: number }>(raw);
          store.setState({ restore: { done: p.bytes_processed, total: p.bytes_total } });
        } catch {
          /* malformed */
        }
      }),
      sock.on('backup restore completed', (ok) => {
        store.setState({ restore: null });
        if (String(ok) === 'false') toastError('Backup restore failed');
        else toast('Backup restored');
        void qc.invalidateQueries({ queryKey: qk.server(id) });
        void qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
      }),
      // schedules (event args per stock UI useServerScheduleSocket, 1.2.9)
      sock.on('schedule started', (sched) =>
        store.setState((st) => ({
          scheduleRuns: { ...st.scheduleRuns, [String(sched)]: { step: null, errors: {} } },
        })),
      ),
      sock.on('schedule step status', (sched, step) =>
        store.setState((st) => {
          const cur = st.scheduleRuns[String(sched)] ?? { step: null, errors: {} };
          return {
            scheduleRuns: {
              ...st.scheduleRuns,
              [String(sched)]: { ...cur, step: step ? String(step) : null },
            },
          };
        }),
      ),
      sock.on('schedule step error', (sched, step, err) =>
        store.setState((st) => {
          const cur = st.scheduleRuns[String(sched)] ?? { step: null, errors: {} };
          return {
            scheduleRuns: {
              ...st.scheduleRuns,
              [String(sched)]: {
                ...cur,
                errors: { ...cur.errors, [String(step)]: String(err ?? 'Step failed') },
              },
            },
          };
        }),
      ),
      sock.on('schedule completed', (sched) => {
        store.setState((st) => {
          const { [String(sched)]: _, ...rest } = st.scheduleRuns;
          return { scheduleRuns: rest };
        });
        void qc.invalidateQueries({ queryKey: ['server', id, 'schedules'] });
      }),
      sock.on('stats', (raw) => {
        try {
          const st = structuredArg<ResourceUsage>(raw);
          powerSeen(st.state as PowerState);
          store.setState((prev) => ({
            stats: st,
            power: st.state,
            samples: [
              ...prev.samples.slice(-(SAMPLE_MAX - 1)),
              { cpu: st.cpu_absolute, mem: st.memory_bytes },
            ],
          }));
          qc.setQueryData(qk.resources(id), st);
        } catch {
          /* malformed frame */
        }
      }),
    ];

    void sock.start();

    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
    const onVis = () => {
      if (document.hidden) {
        // keep the socket while a background file operation is awaited (no replay after reconnect)
        const closeIfIdle = () => {
          if (pendingOperations()) hiddenTimer = setTimeout(closeIfIdle, 60_000);
          else sock.stop();
        };
        hiddenTimer = setTimeout(closeIfIdle, HIDDEN_CLOSE_MS);
      } else {
        if (hiddenTimer) clearTimeout(hiddenTimer);
        if (sock.state === 'closed') sock.reconnectNow();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (hiddenTimer) clearTimeout(hiddenTimer);
      for (const off of offs) off();
      sock.stop();
      store.setState({
        socket: null,
        conn: 'idle',
        stats: null,
        power: null,
        backupProgress: {},
        restore: null,
        install: null,
        transfer: null,
        scheduleRuns: {},
        fileOps: {},
        samples: [],
      });
    };
  }, [id, ready, suspended, store, qc]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

/** Route element for /servers/:id — keeps one socket alive across that server's sections. */
/** Percentage for the lock banner's bar, or null when unknown. */
export function lockProgress(
  s: { status?: unknown; is_transferring?: boolean },
  c: Pick<ConsoleState, 'install' | 'restore' | 'transfer'>,
): { pct: number; detail: string } | null {
  const pctOf = (done: number, total: number) => (total > 0 ? Math.min(100, (done / total) * 100) : null);
  if (s.is_transferring && c.transfer) {
    const pct = pctOf(c.transfer.done, c.transfer.total);
    return pct === null ? null : { pct, detail: `${c.transfer.files.toLocaleString()} files` };
  }
  if (s.status === 'restoring_backup' && c.restore) {
    const pct = pctOf(c.restore.done, c.restore.total);
    return pct === null ? null : { pct, detail: '' };
  }
  if (s.status === 'installing' && c.install) {
    const pct =
      c.install.total === 100
        ? Math.min(100, c.install.progress)
        : pctOf(c.install.progress, c.install.total);
    return pct === null ? null : { pct, detail: c.install.label ?? '' };
  }
  return null;
}

/** True while the setup screen replaces the page (self-serve server installing or failed, not on a page with its own lock handling). */
function useSetupGated(id: string): boolean {
  const server = useServer(id);
  const setup = useSetupState(id, (server.data?.status ?? null) as string | null);
  const section = useLocation().pathname.split('/')[3] ?? '';
  const phase = setup.data?.phase;
  return (
    !!server.data &&
    !server.data.is_suspended &&
    setup.data?.self_serve === true &&
    (phase === 'installing' || phase === 'install_failed') &&
    !OWN_LOCK_PAGES.has(section)
  );
}

function LockBanner({ id }: { id: string }) {
  const server = useServer(id);
  const install = useConsole((c) => c.install);
  const restore = useConsole((c) => c.restore);
  const transfer = useConsole((c) => c.transfer);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  // the setup screen explains the lock itself (and offers Try again), so the banner would only contradict it
  const gated = useSetupGated(id);
  const lock = server.data ? lockReason(server.data) : null;
  if (gated || !lock || !server.data) return null;
  // stock ServerStateGuard: a failed restore is acknowledged with backups/unlock (backups.restore)
  const canUnlockRestore =
    server.data.status === 'backup_restore_failed' && can(server.data, 'backups.restore');
  const unlockRestore = async () => {
    const ok = await confirmDialog({
      title: 'Unlock after the failed restore?',
      message:
        'The restore did not finish, so some files may be from the backup and some from before. Unlocking lets you use the server again; check the files or try the restore again.',
      confirmLabel: 'Unlock',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/backups/unlock', { params: { path: { server: id } } }),
      );
      toast('Server unlocked');
      await qc.invalidateQueries({ queryKey: qk.server(id) });
    } catch (e) {
      toastError((e as Error).message || 'Could not unlock the server');
    } finally {
      setBusy(false);
    }
  };
  const prog = lockProgress(server.data, { install, restore, transfer });
  return (
    <div
      className={lock.tone === 'error' ? 'card ck2 wn' : 'card ck2'}
      role={lock.tone === 'error' ? 'alert' : 'status'}
      style={prog ? { flexWrap: 'wrap' } : undefined}
    >
      <Icon name={lock.tone === 'error' ? 'x' : 'refresh'} />
      <span className="grow">
        {lock.text}
        {prog ? (
          <small className="mute">
            {' '}
            · {prog.pct.toFixed(0)}%{prog.detail ? ` · ${prog.detail}` : ''}
          </small>
        ) : null}
      </span>
      {canUnlockRestore ? (
        <button type="button" className="pbtn ol" disabled={busy} onClick={() => void unlockRestore()}>
          Acknowledge and unlock
        </button>
      ) : null}
      {prog ? (
        <div
          className="bar"
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(prog.pct)}
          style={{ flexBasis: '100%' }}
        >
          <i style={{ width: `${prog.pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: strips terminal colour codes from installer output
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
/** Pages that already show their own install state, so the setup screen leaves them alone. */
const OWN_LOCK_PAGES = new Set(['instances', 'settings']);

/**
 * First-run setup (ADR 0006): a server made by self-serve that is installing, or whose install failed, shows the
 * setup screen instead of the page, because Calagopus refuses every action on it anyway. Once the install succeeds
 * the owner lands on Instances to add Minecraft. Anything that isn't a self-serve server (or an older extension
 * without the route) keeps the plain lock banner.
 */
function SetupGuard({ id }: { id: string }) {
  const server = useServer(id);
  const status = server.data?.status ?? null;
  const setup = useSetupState(id, status as string | null);
  const nav = useNavigate();
  const qc = useQueryClient();
  const lines = useConsole((c) => c.lines);
  const install = useConsole((c) => c.install);
  const phase = setup.data?.phase;
  const gated = useSetupGated(id);
  const [wasGated, setWasGated] = useState(false);
  useEffect(() => {
    if (gated) setWasGated(true);
    else if (wasGated && status === null) {
      setWasGated(false);
      nav(`/servers/${id}/instances`, { replace: true });
    }
  }, [gated, wasGated, status, id, nav]);
  if (gated && server.data && (phase === 'installing' || phase === 'install_failed')) {
    const prog = lockProgress(server.data, { install, restore: null, transfer: null });
    return (
      <SetupGate
        serverId={id}
        name={server.data.name}
        phase={phase}
        canRetry={setup.data?.can_retry === true}
        progress={prog}
        log={lines
          .slice(-8)
          .map((l) => l.text.replace(ANSI, '').trimEnd())
          .filter(Boolean)}
        onRetried={() => void qc.invalidateQueries({ queryKey: qk.server(id) })}
      />
    );
  }
  return <Outlet />;
}

export function ServerLayout() {
  const { id = '' } = useParams();
  return (
    <ServerSocketProvider key={id} id={id}>
      <LockBanner id={id} />
      <ServerAnnouncements id={id} />
      <SetupGuard id={id} />
    </ServerSocketProvider>
  );
}

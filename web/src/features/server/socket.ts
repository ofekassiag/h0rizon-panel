// One Wings console socket per open server, shared by its pages. Ported from v1 (features/servers/socket.tsx,
// verified live against Calagopus 1.2.9): token from GET /api/client/servers/{s}/websocket, `send logs` and
// `send stats` after the first `auth success` of a connection, `stats` arrive as JSON strings. Live stats are also
// written into the resources query cache, so the rail and Home update without polling.
import { api, unwrap } from '@h0/core/api/client';
import type { PowerState, ResourceUsage } from '@h0/core/api/types';
import { ServerSocket, type SocketState, structuredArg } from '@h0/core/ws/ServerSocket';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createStore, type StoreApi, useStore } from 'zustand';
import { qk } from '@/api/queries';

export const MAX_LINES = 2000;
export const SAMPLE_MAX = 60;

export interface ConsoleLine {
  id: number;
  text: string;
  /** a daemon message (Wings), shown muted */
  sys?: boolean;
  /** when it arrived (ms); history from `send logs` gets the time of the replay */
  at: number;
  /** `echo`: a command you sent (`> cmd`); `marker`: an event between lines (Marker `.mkr.sep`) */
  kind?: 'echo' | 'marker';
  tone?: 'ok' | 'warn' | 'err';
  /** the marker's icon when it isn't a power change (backup, share) */
  icon?: 'archive' | 'upload' | 'users';
}

/** Progress of the work that locks a server (WS `install progress`, `transfer progress`, `backup restore progress`). */
export interface LockWork {
  install: { progress: number; total: number; label?: string | null } | null;
  transfer: { done: number; total: number; files: number } | null;
  restore: { done: number; total: number } | null;
}

export interface ConsoleState {
  lines: ConsoleLine[];
  conn: SocketState;
  power: PowerState | null;
  stats: ResourceUsage | null;
  /** the last SAMPLE_MAX live stats frames, for the tile sparklines */
  samples: { cpu: number; mem: number }[];
  socket: ServerSocket | null;
  work: LockWork;
  /** running backups by uuid, from Wings `backup progress` frames */
  backups: Record<string, { done: number; total: number; files: number }>;
}

let lineSeq = 0;
const initial = (): ConsoleState => ({
  lines: [],
  conn: 'idle',
  power: null,
  stats: null,
  samples: [],
  socket: null,
  work: { install: null, transfer: null, restore: null },
  backups: {},
});

export function pushLine(
  store: StoreApi<ConsoleState>,
  text: string,
  extra: Partial<Pick<ConsoleLine, 'sys' | 'kind' | 'tone' | 'icon'>> = {},
) {
  const at = Date.now();
  store.setState((s) => {
    const add = text.split('\n').map((t) => ({ id: ++lineSeq, text: t, at, ...extra }));
    const all = [...s.lines, ...add];
    return { lines: all.length > MAX_LINES ? all.slice(-MAX_LINES) : all };
  });
}
const push = (store: StoreApi<ConsoleState>, text: string, sys?: boolean) =>
  pushLine(store, text, sys ? { sys } : {});

/** Marker words for a power change (Marker README: restarts and state changes are separators). */
export function powerMarker(
  prev: PowerState | null,
  next: PowerState,
): { text: string; tone?: ConsoleLine['tone'] } | null {
  if (prev === null || prev === next) return null;
  if (next === 'starting') return { text: prev === 'stopping' ? 'Restarting' : 'Starting' };
  if (next === 'running') return { text: 'Server is running', tone: 'ok' };
  if (next === 'stopping') return { text: 'Stopping' };
  if (next === 'offline')
    return {
      text: prev === 'starting' ? 'Stopped while starting' : 'Server stopped',
      tone: prev === 'starting' ? 'err' : undefined,
    };
  return null;
}

const setWork = (store: StoreApi<ConsoleState>, w: Partial<LockWork>) =>
  store.setState((s) => ({ work: { ...s.work, ...w } }));

/** Hidden for longer than this → close the socket; reconnect when the tab is visible again. */
const HIDDEN_CLOSE_MS = 5 * 60_000;

export function useServerSocket(id: string, enabled: boolean): StoreApi<ConsoleState> {
  const qc = useQueryClient();
  const [store] = useState(() => createStore<ConsoleState>(initial));
  useEffect(() => {
    if (!enabled || !id) return;
    store.setState(initial());
    const sock = new ServerSocket({
      fetchToken: () =>
        unwrap(api.GET('/api/client/servers/{server}/websocket', { params: { path: { server: id } } })),
    });
    store.setState({ socket: sock });
    let authed = false; // 'auth success' repeats after each token refresh on the same socket
    const offs = [
      sock.on('__state', (st) => {
        if (st !== 'live') authed = false;
        store.setState({ conn: st as SocketState });
      }),
      sock.on('auth success', () => {
        if (authed) return;
        authed = true;
        store.setState({ lines: [] });
        sock.send('send logs');
        sock.send('send stats');
      }),
      sock.on('console output', (l) => push(store, String(l))),
      sock.on('install output', (l) => push(store, String(l))),
      sock.on('daemon message', (l) => push(store, String(l), true)),
      sock.on('daemon error', (l) => push(store, `Daemon error: ${String(l)}`, true)),
      sock.on('status', (st) => {
        const next = String(st) as PowerState;
        const m = powerMarker(store.getState().power, next);
        if (m) pushLine(store, m.text, { kind: 'marker', tone: m.tone });
        store.setState({ power: next });
        if (next === 'offline' || next === 'running') void qc.invalidateQueries({ queryKey: ['server', id] });
      }),
      sock.on('install started', () => {
        setWork(store, { install: null });
        void qc.invalidateQueries({ queryKey: ['server', id] });
      }),
      sock.on('install progress', (raw) => {
        try {
          const p = structuredArg<{ progress: number; total: number; label?: string | null }>(raw);
          if (Number.isFinite(p.progress) && Number.isFinite(p.total)) setWork(store, { install: p });
        } catch {
          /* malformed frame */
        }
      }),
      sock.on('install completed', () => {
        setWork(store, { install: null });
        void qc.invalidateQueries({ queryKey: ['server', id] });
      }),
      sock.on('transfer progress', (raw) => {
        try {
          const p = structuredArg<{
            archive_bytes_processed: number;
            bytes_total: number;
            files_processed: number;
          }>(raw);
          setWork(store, {
            transfer: { done: p.archive_bytes_processed, total: p.bytes_total, files: p.files_processed },
          });
        } catch {
          /* malformed frame */
        }
      }),
      sock.on('transfer status', () => void qc.invalidateQueries({ queryKey: ['server', id] })),
      // backups (Wings events, as the stock useServerBackupSocket reads them [Verified: release-1.2.9])
      sock.on('backup started', () => {
        pushLine(store, 'Backup started', { kind: 'marker', icon: 'archive' });
        void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] });
      }),
      sock.on('backup progress', (uuid, raw) => {
        try {
          const p = structuredArg<{ bytes_processed: number; bytes_total: number; files_processed: number }>(
            raw,
          );
          store.setState((st) => ({
            backups: {
              ...st.backups,
              [String(uuid)]: { done: p.bytes_processed, total: p.bytes_total, files: p.files_processed },
            },
          }));
        } catch {
          /* malformed frame */
        }
      }),
      sock.on('backup completed', (uuid, raw) => {
        let ok = true;
        try {
          ok = structuredArg<{ is_successful?: boolean }>(raw)?.is_successful !== false;
        } catch {
          /* older Wings: no body */
        }
        pushLine(store, ok ? 'Backup finished' : 'Backup failed', {
          kind: 'marker',
          tone: ok ? 'ok' : 'err',
          icon: 'archive',
        });
        store.setState((st) => {
          const { [String(uuid)]: _done, ...rest } = st.backups;
          return { backups: rest };
        });
        void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] });
      }),
      sock.on('backup deleted', () => void qc.invalidateQueries({ queryKey: ['server', id, 'backups'] })),
      sock.on('backup restore started', () => {
        setWork(store, { restore: { done: 0, total: 0 } });
        void qc.invalidateQueries({ queryKey: ['server', id] });
      }),
      sock.on('backup restore progress', (raw) => {
        try {
          const p = structuredArg<{ bytes_processed: number; bytes_total: number }>(raw);
          setWork(store, { restore: { done: p.bytes_processed, total: p.bytes_total } });
        } catch {
          /* malformed frame */
        }
      }),
      sock.on('backup restore completed', () => {
        setWork(store, { restore: null });
        void qc.invalidateQueries({ queryKey: ['server', id] });
      }),
      sock.on('stats', (raw) => {
        try {
          const st = structuredArg<ResourceUsage>(raw);
          const m = powerMarker(store.getState().power, st.state as PowerState);
          if (m) pushLine(store, m.text, { kind: 'marker', tone: m.tone });
          store.setState((prev) => ({
            stats: st,
            power: st.state as PowerState,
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
      if (document.hidden) hiddenTimer = setTimeout(() => sock.stop(), HIDDEN_CLOSE_MS);
      else {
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
      store.setState(initial());
    };
  }, [id, enabled, store, qc]);
  return store;
}

export const useConsole = <T>(store: StoreApi<ConsoleState>, sel: (s: ConsoleState) => T): T =>
  useStore(store, sel);

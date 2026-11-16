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
  sys?: boolean;
}

export interface ConsoleState {
  lines: ConsoleLine[];
  conn: SocketState;
  power: PowerState | null;
  stats: ResourceUsage | null;
  /** the last SAMPLE_MAX live stats frames, for the tile sparklines */
  samples: { cpu: number; mem: number }[];
  socket: ServerSocket | null;
}

let lineSeq = 0;
const initial = (): ConsoleState => ({
  lines: [],
  conn: 'idle',
  power: null,
  stats: null,
  samples: [],
  socket: null,
});

function push(store: StoreApi<ConsoleState>, text: string, sys?: boolean) {
  store.setState((s) => {
    const add = text.split('\n').map((t) => ({ id: ++lineSeq, text: t, sys }));
    const all = [...s.lines, ...add];
    return { lines: all.length > MAX_LINES ? all.slice(-MAX_LINES) : all };
  });
}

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
      sock.on('status', (st) => store.setState({ power: String(st) as PowerState })),
      sock.on('stats', (raw) => {
        try {
          const st = structuredArg<ResourceUsage>(raw);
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

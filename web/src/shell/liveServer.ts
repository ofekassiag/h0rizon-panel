// The open server's live socket store, shared with the shell's status bar (Variant 9, owner 2026-11-28). ServerLayout
// owns the one Wings socket per server; it publishes the store here while it is mounted, so the shell reads the same
// live state and stats without opening a second socket.
import { useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand';
import type { ConsoleState } from '@/features/server/socket';

type Live = { id: string; store: StoreApi<ConsoleState> } | null;
let live: Live = null;
const subs = new Set<() => void>();

export function publishLiveServer(id: string, store: StoreApi<ConsoleState>): () => void {
  live = { id, store };
  for (const f of subs) f();
  return () => {
    if (live?.store === store) {
      live = null;
      for (const f of subs) f();
    }
  };
}

export function useLiveServer(): Live {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => live,
    () => null,
  );
}

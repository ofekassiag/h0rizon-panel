import { useCallback, useEffect, useRef, useState } from 'react';
import { useConsole } from '@/features/servers/socket';
import { cmd, parseJoinLeave, parseListOutput } from '@/lib/minecraft/players';

export interface OnlineState {
  names: string[];
  max: number | null;
  known: boolean; // true once a list reply was seen
  refreshing: boolean;
  refresh: () => void;
}

/**
 * Online players without a backend: ask the server with `minecraft:list` over the console socket,
 * then follow `joined/left the game` lines. (A server-side Server List Ping arrives with the extension, plan.md §21.)
 */
export function useOnlinePlayers(enabled: boolean): OnlineState {
  const sock = useConsole((s) => s.socket);
  const conn = useConsole((s) => s.conn);
  const power = useConsole((s) => s.power);
  const [names, setNames] = useState<string[]>([]);
  const [max, setMax] = useState<number | null>(null);
  const [known, setKnown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef(false);

  const refresh = useCallback(() => {
    if (!sock || conn !== 'live') return;
    pending.current = true;
    setRefreshing(true);
    sock.send('send command', cmd.list());
    setTimeout(() => {
      pending.current = false;
      setRefreshing(false);
    }, 4000);
  }, [sock, conn]);

  useEffect(() => {
    if (!sock) return;
    return sock.on('console output', (raw) => {
      const line = String(raw);
      // only right after we asked (`list`), never from unprompted output
      const list = pending.current ? parseListOutput(line) : null;
      if (list) {
        setNames(list.names);
        setMax(list.max);
        setKnown(true);
        pending.current = false;
        setRefreshing(false);
        return;
      }
      const jl = parseJoinLeave(line);
      if (jl)
        setNames((cur) =>
          jl.joined ? (cur.includes(jl.name) ? cur : [...cur, jl.name]) : cur.filter((n) => n !== jl.name),
        );
    });
  }, [sock]);

  const running = power === 'running';
  useEffect(() => {
    if (enabled && running && conn === 'live') refresh();
    if (!running) {
      setNames([]);
      setKnown(false);
    }
  }, [enabled, running, conn, refresh]);

  return { names, max, known, refreshing, refresh };
}

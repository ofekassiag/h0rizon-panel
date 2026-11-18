// Home › server card facts. useBootLine: the caption while a server starts ("Loading 112 mods…", design system HomeOverview). Each starting
// server's console is read through its own Wings socket (token from GET /api/client/servers/{s}/websocket, then
// `send logs` after `auth success`, as features/server/socket.ts does [Verified: release-1.2.9]); only the latest
// boot step is kept and the socket closes as soon as the server is no longer starting.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { isMinecraftEgg } from '@h0/core/minecraft/commands';
import { at } from '@h0/core/minecraft/gameRoot';
import { parseProperties, toRecord } from '@h0/core/minecraft/properties';
import { can } from '@h0/core/permissions';
import { ServerSocket } from '@h0/core/ws/ServerSocket';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { bootStep } from '@/features/server/logFacts';
import { readText, useGameRoot } from '@/features/server/queries';

export function useBootLine(s: ApiServer, starting: boolean): string | null {
  const [step, setStep] = useState<string | null>(null);
  const ok = starting && can(s, 'control.read-console');
  const id = s.uuid_short;
  useEffect(() => {
    setStep(null);
    if (!ok) return;
    const sock = new ServerSocket({
      fetchToken: () =>
        unwrap(api.GET('/api/client/servers/{server}/websocket', { params: { path: { server: id } } })),
      maxTokenFailures: 2,
    });
    let authed = false;
    const offs = [
      sock.on('auth success', () => {
        if (authed) return;
        authed = true;
        sock.send('send logs');
      }),
      sock.on('console output', (l) => {
        const next = bootStep(String(l));
        if (next !== null) setStep(next || null);
      }),
    ];
    void sock.start();
    return () => {
      for (const off of offs) off();
      sock.stop();
    };
  }, [id, ok]);
  return ok ? step : null;
}

/** The slot count of a server that doesn't answer pings (stopped or starting): `max-players` from the game's
 *  server.properties (the active instance's on multi-instance servers). Null when unknown. */
export function useMaxPlayers(s: ApiServer, enabled: boolean): number | null {
  const want = enabled && isMinecraftEgg(s.egg?.name) && can(s, 'files.read-content') && !s.is_suspended;
  const { root } = useGameRoot(want ? s : undefined);
  const q = useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'mc', root, '/server.properties'],
    queryFn: async () => {
      const t = await readText(s.uuid_short, at(root ?? '/', 'server.properties'));
      return t ? toRecord(parseProperties(t)) : {};
    },
    enabled: want && root !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const n = Number((q.data as Record<string, string> | undefined)?.['max-players']);
  return want && Number.isFinite(n) && n > 0 ? n : null;
}

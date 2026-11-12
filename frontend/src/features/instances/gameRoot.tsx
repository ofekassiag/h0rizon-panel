import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/States';
import type { ApiServer } from '@/lib/api/types';
import { instancesKey, readOptional } from './api';
import {
  ACTIVE_FILE,
  type InstanceMeta,
  isMultiInstance,
  metaPath,
  parseMeta,
  ROOT,
  SLUG_RE,
  trimLine,
} from './model';

export interface GameRoot {
  /** Folder the game runs in: `/` normally, `/instances/<slug>` on multi-instance servers; null if none is active. */
  root: string | null;
  instance: string | null;
  multi: boolean;
  pending: boolean;
  error: unknown;
}

/**
 * Where server.properties, worlds, player lists, eula.txt, plugins and mods live. On a multi-instance server that is
 * the active instance's folder, from `.h0/active` (the same file the launcher reads), not the `active` symlink:
 * the link is only refreshed at boot, so it lags a switch made while the server was stopped.
 */
export function useGameRoot(server: ApiServer | undefined): GameRoot {
  const multi = !!server && isMultiInstance(server);
  const id = server?.uuid ?? '';
  const q = useQuery({
    queryKey: [...instancesKey(id), 'active'],
    queryFn: async () => trimLine(await readOptional(id, ACTIVE_FILE)),
    enabled: multi && !server?.is_suspended,
    staleTime: 15_000,
    retry: false,
  });
  if (!server) return { root: null, instance: null, multi: false, pending: true, error: null };
  if (!multi) return { root: '/', instance: null, multi: false, pending: false, error: null };
  const slug = q.data && SLUG_RE.test(q.data) ? q.data : null;
  return {
    root: slug ? `${ROOT}/${slug}` : null,
    instance: slug,
    multi: true,
    pending: q.isPending && !server.is_suspended,
    error: q.error,
  };
}

/** The active instance's `instance.json` (software, version, Java), or null on normal servers / unreadable. */
export function useActiveInstanceMeta(server: ApiServer | undefined, game: GameRoot) {
  const id = server?.uuid ?? '';
  return useQuery<InstanceMeta | null>({
    queryKey: [...instancesKey(id), 'meta', game.instance],
    queryFn: async () => parseMeta(await readOptional(id, metaPath(game.instance ?? ''))),
    enabled: !!game.instance,
    staleTime: 30_000,
    retry: false,
  });
}

/** `at('/instances/a', 'server.properties')` → `/instances/a/server.properties`; `at('/', 'x')` → `/x`. */
export function at(root: string, path: string): string {
  const p = path.replace(/^\/+/, '');
  return root === '/' ? `/${p}` : `${root.replace(/\/+$/, '')}/${p}`;
}

/** Shown by game pages on a multi-instance server with no active instance. */
export function NoActiveInstance({ serverId }: { serverId: string }) {
  return (
    <EmptyState>
      This server runs instances, and none is active yet. Create or switch to one under{' '}
      <Link to={`/servers/${serverId}/instances`}>Instances</Link>.
    </EmptyState>
  );
}

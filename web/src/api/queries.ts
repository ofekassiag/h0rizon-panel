// Query keys and the shared hooks (REBUILD_PLAN §3.7). Raw text and parsed data never share a key (PITFALLS).
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, ResourceUsage } from '@h0/core/api/types';
import { setAccountPermissions } from '@h0/core/permissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export const qk = {
  account: ['account'] as const,
  settings: ['settings'] as const,
  servers: (search: string, other: boolean) => ['servers', 'list', search, other] as const,
  server: (id: string) => ['server', id] as const,
  resources: (id: string) => ['server', id, 'resources'] as const,
};

export function usePublicSettings() {
  return useQuery({
    queryKey: qk.settings,
    queryFn: () => unwrap(api.GET('/api/settings')),
    staleTime: 5 * 60_000,
  });
}

export function useAccount() {
  return useQuery({
    queryKey: qk.account,
    queryFn: () =>
      unwrap(api.GET('/api/client/account')).then((d) => {
        setAccountPermissions(d.user);
        return d.user;
      }),
    retry: false,
    staleTime: 60_000,
  });
}

/** Up to 100 servers; `other` lists servers that aren't yours (admins with servers.read; stock "Foreign"). */
export function useServers(search = '', other = false) {
  return useQuery({
    queryKey: qk.servers(search, other),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers', { params: { query: { page: 1, per_page: 100, search, other } } }),
      ).then((d) => d.servers.data as ApiServer[]),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

/** Resources every 10 s while the tab is visible (the server page uses the Wings socket instead). */
export function useResources(id: string, enabled = true) {
  return useQuery({
    queryKey: qk.resources(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/resources', { params: { path: { server: id } } })).then(
        (d) => d.resources as ResourceUsage,
      ),
    enabled: enabled && id !== '',
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export type PowerAction = 'start' | 'stop' | 'restart' | 'kill';

export function usePower(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: PowerAction) =>
      unwrap(
        api.POST('/api/client/servers/{server}/power', {
          params: { path: { server: id } },
          body: { action },
        }),
      ),
    onSuccess: () => setTimeout(() => qc.invalidateQueries({ queryKey: qk.resources(id) }), 1500),
  });
}

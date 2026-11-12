import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { claimDrafts } from '@/features/files/drafts';
import { setAccountPermissions } from '@/lib/permissions';
import { api, unwrap } from './client';

export const qk = {
  account: ['account'] as const,
  settings: ['settings'] as const,
  servers: (search = '', other = false) => ['servers', search, other] as const,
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
        claimDrafts(d.user.uuid);
        return d.user;
      }),
    retry: false,
    staleTime: 60_000,
  });
}

/** `other: true` lists servers the account doesn't own or share (admins with `servers.read`; stock "Foreign"). */
export function useServers(search = '', other = false) {
  return useQuery({
    queryKey: qk.servers(search, other),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers', {
          params: { query: { page: 1, per_page: 100, search, other } },
        }),
      ).then((d) => d.servers),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useServer(id: string) {
  return useQuery({
    queryKey: qk.server(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}', { params: { path: { server: id } } })).then(
        (d) => d.server,
      ),
    enabled: id !== '',
  });
}

/** Polls resources (10 s) only while the tab is visible; the console view will use the Wings WS instead. */
export function useResources(id: string, enabled = true) {
  return useQuery({
    queryKey: qk.resources(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/resources', { params: { path: { server: id } } })).then(
        (d) => d.resources,
      ),
    enabled: enabled && id !== '',
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

export function useAccountActivity(perPage = 6) {
  return useQuery({
    queryKey: ['account', 'activity', perPage],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/account/activity', { params: { query: { page: 1, per_page: perPage } } }),
      ).then((d) => d.activities),
    staleTime: 30_000,
  });
}

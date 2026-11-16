// Account data: core Calagopus routes only [Verified: openapi 1.2.9, /api/client/account/*]. Every write that
// proves who you are (email, password, two-step, passkeys) sends the current password, as core requires.
import { api, unwrap } from '@h0/core/api/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { qk } from '@/api/queries';

export const ak = {
  sessions: ['account', 'sessions'] as const,
  ssh: ['account', 'ssh-keys'] as const,
  apiKeys: ['account', 'api-keys'] as const,
  passkeys: ['account', 'security-keys'] as const,
  oauth: ['account', 'oauth-links'] as const,
  providers: ['account', 'oauth-providers'] as const,
  perms: ['permissions'] as const,
};

const page = { query: { page: 1, per_page: 100 } } as never;
type Paged<T> = { data: T[] };

export interface Session {
  uuid: string;
  ip: string;
  user_agent: string;
  is_using: boolean;
  last_used: string;
  created: string;
}
export interface SshKey {
  uuid: string;
  name: string;
  fingerprint: string;
  created: string;
}
export interface ApiKey {
  uuid: string;
  name: string;
  key_start: string;
  allowed_ips: string[];
  enabled: boolean;
  user_permissions: string[];
  admin_permissions: string[];
  server_permissions: string[];
  last_used?: string | null;
  expires?: string | null;
  created: string;
}
export interface Passkey {
  uuid: string;
  name: string;
  last_used?: string | null;
  created: string;
}
export interface OauthLink {
  uuid: string;
  oauth_provider: { uuid: string; name: string };
  identifier: string;
  last_used?: string | null;
  created: string;
}

const list =
  <T>(path: string, key: string) =>
  () =>
    unwrap(api.GET(path as never, { params: page } as never)).then(
      (d) => ((d as Record<string, Paged<T>>)[key]?.data ?? []) as T[],
    );

export const useSessions = () =>
  useQuery({
    queryKey: ak.sessions,
    queryFn: list<Session>('/api/client/account/sessions', 'sessions'),
    retry: false,
  });
export const useSshKeys = () =>
  useQuery({
    queryKey: ak.ssh,
    queryFn: list<SshKey>('/api/client/account/ssh-keys', 'ssh_keys'),
    retry: false,
  });
export const useApiKeys = () =>
  useQuery({
    queryKey: ak.apiKeys,
    queryFn: list<ApiKey>('/api/client/account/api-keys', 'api_keys'),
    retry: false,
  });
export const usePasskeys = () =>
  useQuery({
    queryKey: ak.passkeys,
    queryFn: list<Passkey>('/api/client/account/security-keys', 'security_keys'),
    retry: false,
  });
export const useOauthLinks = () =>
  useQuery({
    queryKey: ak.oauth,
    queryFn: list<OauthLink>('/api/client/account/oauth-links', 'oauth_links'),
    retry: false,
  });

/** Permission keys a user may grant an API key (`GET /api/client/permissions`). */
export const usePermissionKeys = () =>
  useQuery({
    queryKey: ak.perms,
    queryFn: () =>
      unwrap(api.GET('/api/client/permissions')).then((d) => {
        const flat = (g: unknown) =>
          Object.entries((g ?? {}) as Record<string, { permissions?: Record<string, string> }>).flatMap(
            ([grp, v]) => Object.keys(v.permissions ?? {}).map((p) => `${grp}.${p}`),
          );
        const r = d as unknown as Record<string, unknown>;
        return { user: flat(r.user_permissions), server: flat(r.server_permissions) };
      }),
    staleTime: 3600_000,
    retry: false,
  });

/** Refetches the account (header name, avatar, two-step state) after a change. */
export function useRefreshAccount() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: qk.account });
}

export const updateProfile = (body: {
  username?: string;
  name_first?: string | null;
  name_last?: string | null;
}) => unwrap(api.PATCH('/api/client/account', { body: body as never }));

export async function uploadAvatar(file: Blob): Promise<string> {
  const r = await fetch('/api/client/account/avatar', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const j = (await r.json().catch(() => ({}))) as { avatar?: string; errors?: string[] };
  if (!r.ok) throw new Error(j.errors?.[0] ?? `HTTP ${r.status}`);
  return j.avatar ?? '';
}
export const removeAvatar = () => unwrap(api.DELETE('/api/client/account/avatar'));

export const changeEmail = (email: string, password: string) =>
  unwrap(api.PUT('/api/client/account/email', { body: { email, password } }));
export const resendVerification = () => unwrap(api.POST('/api/client/account/email/resend-verification'));
export const changePassword = (password: string, new_password: string) =>
  unwrap(api.PUT('/api/client/account/password', { body: { password, new_password } }));

export const totpSetup = () =>
  unwrap(api.GET('/api/client/account/two-factor')) as Promise<{ otp_url: string; secret: string }>;
export const totpEnable = (code: string, password: string) =>
  unwrap(api.POST('/api/client/account/two-factor', { body: { code, password } })) as Promise<{
    recovery_codes: string[];
  }>;
export const totpDisable = (code: string, password: string) =>
  unwrap(api.DELETE('/api/client/account/two-factor', { body: { code, password } }));

export const passkeyStart = (name: string, password: string) =>
  unwrap(
    api.POST('/api/client/account/security-keys', {
      body: { name, password, allow_usernameless_login: true },
    }),
  ) as Promise<{ security_key: Passkey; options: unknown }>;
export const passkeyFinish = (uuid: string, credential: unknown) =>
  unwrap(
    api.POST('/api/client/account/security-keys/{security_key}/challenge', {
      params: { path: { security_key: uuid } } as never,
      body: { public_key_credential: credential } as never,
    }),
  );
export const passkeyRename = (uuid: string, name: string) =>
  unwrap(
    api.PATCH('/api/client/account/security-keys/{security_key}', {
      params: { path: { security_key: uuid } },
      body: { name },
    }),
  );
export const passkeyDelete = (uuid: string, password: string) =>
  unwrap(
    api.DELETE('/api/client/account/security-keys/{security_key}', {
      params: { path: { security_key: uuid } },
      body: { password },
    }),
  );

export const sshAdd = (name: string, public_key: string) =>
  unwrap(api.POST('/api/client/account/ssh-keys', { body: { name, public_key } }));
export const sshImport = (provider: string, username: string) =>
  unwrap(
    api.POST('/api/client/account/ssh-keys/import', { body: { provider, username } as never }),
  ) as Promise<{
    ssh_keys: SshKey[];
  }>;
export const sshRename = (uuid: string, name: string) =>
  unwrap(
    api.PATCH('/api/client/account/ssh-keys/{ssh_key}', {
      params: { path: { ssh_key: uuid } },
      body: { name },
    }),
  );
export const sshDelete = (uuid: string) =>
  unwrap(api.DELETE('/api/client/account/ssh-keys/{ssh_key}', { params: { path: { ssh_key: uuid } } }));

export const apiKeyCreate = (body: {
  name: string;
  allowed_ips: string[];
  user_permissions: string[];
  server_permissions: string[];
}) =>
  unwrap(
    api.POST('/api/client/account/api-keys', {
      body: { ...body, enabled: true, admin_permissions: [] } as never,
    }),
  ) as Promise<{ api_key: ApiKey; key: string }>;
export const apiKeySetEnabled = (uuid: string, enabled: boolean) =>
  unwrap(
    api.PATCH('/api/client/account/api-keys/{api_key}', {
      params: { path: { api_key: uuid } },
      body: { enabled } as never,
    }),
  );
export const apiKeyRecreate = (uuid: string) =>
  unwrap(
    api.POST('/api/client/account/api-keys/{api_key}/recreate', { params: { path: { api_key: uuid } } }),
  ) as Promise<{ key: string }>;
export const apiKeyDelete = (uuid: string) =>
  unwrap(api.DELETE('/api/client/account/api-keys/{api_key}', { params: { path: { api_key: uuid } } }));

export const sessionEnd = (uuid: string) =>
  unwrap(api.DELETE('/api/client/account/sessions/{session}', { params: { path: { session: uuid } } }));
export const sessionsEndOthers = () => unwrap(api.DELETE('/api/client/account/sessions'));

export const oauthUnlink = (uuid: string) =>
  unwrap(
    api.DELETE('/api/client/account/oauth-links/{oauth_link}', { params: { path: { oauth_link: uuid } } }),
  );

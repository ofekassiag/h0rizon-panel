import type { ApiServer } from './api/types';

/**
 * Client-side permission check, for hiding UI only. The backend always enforces.
 * Mirrors the stock Calagopus UI [Verified: stock bundle, 1.2.9]: effective permissions are the
 * server's `permissions` plus the account role's `server_permissions`; `*` grants everything.
 * Root admins (`admin: true`) bypass roles (docs: /docs/panel/features/admin/roles).
 */
let account: { admin: boolean; role: readonly string[] } = { admin: false, role: [] };

/** Called when the account loads (lib/api/queries.ts useAccount). */
export function setAccountPermissions(a: {
  admin?: boolean;
  role?: { server_permissions?: readonly string[]; admin_permissions?: readonly string[] } | null;
}) {
  account = { admin: !!a.admin, role: a.role?.server_permissions ?? [] };
  adminPerms = a.role?.admin_permissions ?? [];
}

let adminPerms: readonly string[] = [];

/** Admin-area permission: root admins have all; others what their role grants (`servers.read`, `users.update`…). */
export function canAdmin(perm: string): boolean {
  if (account.admin) return true;
  const [group] = perm.split('.');
  return adminPerms.includes(perm) || adminPerms.includes(`${group}.*`);
}

/** Whether the admin area opens at all for this account. */
export const hasAdmin = () => account.admin || adminPerms.length > 0;

export function can(server: Pick<ApiServer, 'permissions' | 'is_owner'>, perm: string): boolean {
  if (server.is_owner || account.admin) return true;
  // Calagopus sends ["*"] whenever there is no subuser row (server/mod.rs into_api_object), which for a
  // non-owner, non-admin means access through their role only: then only the role's permissions count
  // (the backend checks those exactly). A real subuser row can never hold "*".
  const roleOnly = server.permissions.length === 1 && server.permissions[0] === '*';
  const held = roleOnly ? [...account.role] : [...server.permissions, ...account.role];
  if (held.includes('*') || held.includes(perm)) return true;
  if (perm.endsWith('.*')) return held.some((h) => h.startsWith(perm.slice(0, -1)));
  const [group] = perm.split('.');
  return held.includes(`${group}.*`);
}

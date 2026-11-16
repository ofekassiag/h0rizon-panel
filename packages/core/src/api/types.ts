import type { components } from './schema';

type S = components['schemas'];

export type ApiServer = S['ApiServer'];
export type ApiFullUser = S['ApiFullUser'];
export type ApiServerAllocation = S['ApiServerAllocation'];
export type ResourceUsage = S['ResourceUsage'];

/**
 * ServerStatus is a dangling $ref in the Calagopus 1.2.9 spec (see scripts/gen-api.mjs).
 * Values verified from source shared/src/models/server/mod.rs @ release-1.2.9.
 */
export type ServerStatus =
  | 'installing'
  | 'install_failed'
  | 'restoring_backup'
  | 'backup_restore_failed'
  | null;

/** Runtime power state reported by Wings (ResourceUsage.state). */
export type PowerState = 'offline' | 'starting' | 'stopping' | 'running';

export function serverStatus(server: ApiServer): ServerStatus {
  return (server.status as ServerStatus | undefined) ?? null;
}

export type AdminServer = S['AdminApiServer'];
export type AdminNode = S['AdminApiNode'];
export type AdminUser = S['AdminApiUser'];
export type AdminRole = S['AdminApiRole'];

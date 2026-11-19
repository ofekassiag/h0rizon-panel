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

/* Database instances, the database explorer, backup groups and tunnels (plan §5). */
export type DbAgentType = S['DatabaseAgentType'];
export type DbTemplate = S['ApiDatabaseAgentTemplate'];
export type DbInstance = S['ApiServerDatabaseInstance'];
export type DbInstanceDatabase = S['ApiServerDatabaseInstanceDatabase'];
export type DbInstanceUser = S['ApiServerDatabaseInstanceUser'];
export type DbPermission = S['DatabasePermission'];
/** ServerDatabaseInstanceStatus is a dangling $ref; shared/src/models/server_database_instance.rs @ release-1.2.9. */
export type DbInstanceStatus = 'restoring_backup' | null;
export type SchemaTable = S['SchemaTable'];
export type QueryResultSet = S['QueryResultSet'];
export type QueryValue = S['QueryValue'];
export type BackupGroup = S['ApiServerBackupGroup'];
export type BackupRetention = S['BackupRetention'];
export type ServerTunnel = S['ApiServerTunnel'];
export type TunnelPort = S['ServerTunnelPort'];
export type TunnelPeer = S['ServerTunnelPeer'];
export type TunnelProtocol = S['TunnelProtocol'];

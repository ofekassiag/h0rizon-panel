import type { ApiServer, PowerState, ServerStatus } from '@/lib/api/types';
import { serverStatus } from '@/lib/api/types';

export type DotTone = 'running' | 'starting' | 'stopping' | 'error' | 'idle';

export interface StatusInfo {
  tone: DotTone;
  label: string;
}

/** Combines Calagopus server status (install/suspension) with the Wings power state. */
export function describeStatus(server: ApiServer, power?: PowerState | null): StatusInfo {
  const s: ServerStatus = serverStatus(server);
  if (server.is_suspended) return { tone: 'error', label: 'Suspended' };
  if (s === 'installing') return { tone: 'starting', label: 'Installing' };
  if (s === 'install_failed') return { tone: 'error', label: 'Install failed' };
  if (s === 'restoring_backup') return { tone: 'starting', label: 'Restoring' };
  if (s === 'backup_restore_failed') return { tone: 'error', label: 'Restore failed' };
  if (server.is_transferring) return { tone: 'starting', label: 'Transferring' };
  switch (power) {
    case 'running':
      return { tone: 'running', label: 'Running' };
    case 'starting':
      return { tone: 'starting', label: 'Starting' };
    case 'stopping':
      return { tone: 'stopping', label: 'Stopping' };
    case 'offline':
      return { tone: 'idle', label: 'Offline' };
    default:
      return { tone: 'idle', label: 'Unknown' };
  }
}

export function Dot({ tone, className = '' }: { tone: DotTone; className?: string }) {
  return <i className={`dot ${tone === 'idle' ? '' : tone} ${className}`.trim()} aria-hidden />;
}

/** DS rule: status is never colour alone — dot + text. */
export function StatusChip({ info }: { info: StatusInfo }) {
  return (
    <span className="chip">
      <Dot tone={info.tone} />
      {info.label}
    </span>
  );
}

/**
 * Mirrors Calagopus `Server::unavailable_reason` (1.2.9): while one of these holds, every client server
 * route except GET server, websocket, install cancel and backup unlock answers 409. Suspension is
 * handled per page, so it isn't included here.
 */
export function lockReason(server: ApiServer): { tone: 'starting' | 'error'; text: string } | null {
  if (server.is_suspended) return null;
  if (server.is_transferring)
    return {
      tone: 'starting',
      text: 'This server is being moved to another node. Actions are paused until the transfer finishes.',
    };
  switch (serverStatus(server)) {
    case 'installing':
      return {
        tone: 'starting',
        text: 'Installing. Follow the progress in the console. Other actions are paused until it finishes.',
      };
    case 'install_failed':
      return {
        tone: 'error',
        text: 'The last installation failed, so Calagopus has locked this server. Check the console for the reason, then acknowledge it under Settings (or ask an administrator).',
      };
    case 'restoring_backup':
      return { tone: 'starting', text: 'A backup is being restored. Actions are paused until it finishes.' };
    case 'backup_restore_failed':
      return {
        tone: 'error',
        text: 'Restoring a backup failed, so this server is locked. Check the files, then unlock it (needs restore access) or ask an administrator.',
      };
    default:
      return null;
  }
}

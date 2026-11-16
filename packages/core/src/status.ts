import type { ApiServer, PowerState, ServerStatus } from './api/types';
import { serverStatus } from './api/types';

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
        text: 'The last installation failed, so Calagopus has locked this server. Check the console for the reason, then acknowledge it here (or ask an administrator).',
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

/** Live progress of the work that locks a server (WS frames), in the shape the socket store keeps. */
export interface LockWorkProgress {
  install: { progress: number; total: number; label?: string | null } | null;
  transfer: { done: number; total: number; files: number } | null;
  restore: { done: number; total: number } | null;
}

/** Percent and a detail line for the lock banner or the setup dialog, or null when unknown (ported from v1). */
export function lockProgress(
  s: { status?: unknown; is_transferring?: boolean },
  w: LockWorkProgress,
): { pct: number; detail: string } | null {
  const pctOf = (done: number, total: number) => (total > 0 ? Math.min(100, (done / total) * 100) : null);
  if (s.is_transferring && w.transfer) {
    const pct = pctOf(w.transfer.done, w.transfer.total);
    return pct === null ? null : { pct, detail: `${w.transfer.files.toLocaleString('en')} files` };
  }
  if (s.status === 'restoring_backup' && w.restore) {
    const pct = pctOf(w.restore.done, w.restore.total);
    return pct === null ? null : { pct, detail: '' };
  }
  if (s.status === 'installing' && w.install) {
    const pct =
      w.install.total === 100
        ? Math.min(100, w.install.progress)
        : pctOf(w.install.progress, w.install.total);
    return pct === null ? null : { pct, detail: w.install.label ?? '' };
  }
  return null;
}

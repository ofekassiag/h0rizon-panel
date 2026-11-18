// How many backups a backup schedule keeps (Home › Coming up "· keeps 3"). Calagopus has no retention field: a
// `create_backup` step on a full server evicts the oldest unlocked backup first, so the server's backup limit is what
// stays (backups/mod.rs evict_for_create, client and remote routes [Verified: release-1.2.9]). Each extra
// `delete_backup` step that picks the oldest backup lowers that by one.
import type { Step } from './model';

/** Backups kept by a schedule with these steps on a server allowed `limit` backups, or null (not a backup schedule,
 *  or no limit to keep to). */
export function backupKeeps(steps: readonly Pick<Step, 'action'>[], limit: number): number | null {
  const creates = steps.filter((x) => x.action.type === 'create_backup').length;
  if (!creates || !(limit > 0)) return null;
  const prunes = steps.filter((x) => {
    const a = x.action as { type: string; backup?: { mode?: string } };
    return a.type === 'delete_backup' && a.backup?.mode === 'oldest';
  }).length;
  return Math.max(1, limit - prunes);
}

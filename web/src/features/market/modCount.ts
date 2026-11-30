// Shared query key for marketplace moderation state (blocked add-ons, admin queue).
import { useQuery } from '@tanstack/react-query';
import { useAccount } from '@/api/queries';
import { queueQuery } from '@/features/admin/api';

export const modKey = ['admin', 'market', 'moderation'] as const;

/** Open reports and preset submissions waiting; null for non-admins or a panel without the queue. */
export function useModerationCount() {
  const admin = useAccount().data?.admin ?? false;
  const q = useQuery({ ...queueQuery, enabled: admin });
  if (!admin || !q.data) return null;
  return q.data.reports.length + q.data.presets.length;
}

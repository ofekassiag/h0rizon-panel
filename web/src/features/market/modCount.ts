// The Marketplace bar's Moderation tab (D-046 phase 3): shown to admins, with how many things wait for them. Kept
// apart from Moderation.tsx so the bar doesn't load the whole page.
import { getModeration } from '@h0/core/marketPresets';
import { useQuery } from '@tanstack/react-query';
import { useAccount } from '@/api/queries';
import { queueQuery } from '@/features/admin/api';

export const modKey = ['admin', 'market', 'moderation'] as const;

/** Reports, submissions and held reviews waiting; null for players or a panel without the queue. */
export function useModerationCount() {
  const admin = useAccount().data?.admin ?? false;
  // players never ask for the admin queue
  const q = useQuery({ ...queueQuery, enabled: admin });
  const m = useQuery({
    queryKey: modKey,
    queryFn: getModeration,
    enabled: admin,
    retry: false,
    staleTime: 60_000,
  });
  if (!admin || !q.data) return null;
  return q.data.reports.length + q.data.presets.length + (m.data?.held.length ?? 0);
}

// MCJars data for the software pickers (Settings › Software, New instance, admin Create server): types, versions
// per type, builds per version. Cached for the session; MCJars changes a few times a day.
import { SOFTWARE } from '@h0/core/instances';
import { fetchBuilds, fetchTypes, fetchVersions, type McType } from '@h0/core/mcjars';
import { useQuery } from '@tanstack/react-query';

export const mcKey = ['mcjars'] as const;

export const useMcTypes = (enabled = true) =>
  useQuery({
    queryKey: [...mcKey, 'types'],
    queryFn: ({ signal }) => fetchTypes(signal),
    staleTime: 3_600_000,
    retry: 1,
    enabled,
  });

export const useMcVersions = (type: string | null) =>
  useQuery({
    queryKey: [...mcKey, 'versions', type],
    queryFn: ({ signal }) => fetchVersions(type ?? '', signal),
    enabled: !!type,
    staleTime: 600_000,
    retry: 1,
  });

export const useMcBuilds = (type: string | null, version: string | null) =>
  useQuery({
    queryKey: [...mcKey, 'builds', type, version],
    queryFn: ({ signal }) => fetchBuilds(type ?? '', version ?? '', signal),
    enabled: !!type && !!version,
    staleTime: 600_000,
    retry: 1,
  });

/** The display name for an instance's `software` (MCJars name when known, else our own list, else the id). */
export function swName(types: McType[] | undefined, slug: string): string {
  return (
    types?.find((t) => t.slug === slug)?.name ?? SOFTWARE.find((x) => x.id === slug)?.label ?? slug ?? ''
  );
}

/** "today", "3 days ago", "Dec 2024": short dates for version and build rows. */
export function shortDate(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(t)) return '';
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

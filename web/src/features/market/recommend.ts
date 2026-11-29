// Recommendations for one install target, scored server-side by the extension (`market::recommend`, D-045):
// GET /api/client/servers/{server}/h0rizon/market/recommendations?target=<instance> [Verified: extension
// src/routes/engine.rs `recommendations`]. Used by Home › Suggestion and the Marketplace's "Recommended for" row.
import type { Listing } from '@h0/core/marketCatalog';
import { useQuery } from '@tanstack/react-query';
import { h0json } from '@/features/admin/api';
import type { InstallItem } from './InstallDialog';

export interface Rec {
  provider: 'modrinth';
  project_id: string;
  slug: string;
  title: string;
  description: string;
  icon_url: string | null;
  downloads: number;
  category: 'plugin' | 'mod';
  score: number;
  /** memory | crash | missing | peers | popular */
  signal: string;
  headline: string;
  reason: string;
  reasons: string[];
}
export interface Recommendations {
  software: string | null;
  version: string | null;
  category: 'plugin' | 'mod' | null;
  items: Rec[];
}

export const recsKey = (server: string, instance: string | null) =>
  ['market', 'recommendations', server, instance] as const;

export function useRecommendations(server: string | undefined, instance: string | null) {
  return useQuery({
    queryKey: recsKey(server ?? '', instance),
    queryFn: () =>
      h0json<Recommendations>(
        'GET',
        `/api/client/servers/${encodeURIComponent(server ?? '')}/h0rizon/market/recommendations${
          instance ? `?target=${encodeURIComponent(instance)}` : ''
        }`,
      ),
    enabled: !!server,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** A recommendation as a catalog card: the reason stands in for the description. The engine only returns projects
 *  with a release for the target's version, so that version is the card's. */
export const recListing = (r: Rec, version?: string | null): Listing =>
  ({
    provider: r.provider,
    project_id: r.project_id,
    slug: r.slug,
    title: r.title,
    description: r.reason,
    author: '',
    downloads: r.downloads,
    icon_url: r.icon_url,
    categories: [],
    versions: version ? [version] : [],
    page_url: null,
    category: r.category,
  }) as Listing;

export const recInstall = (r: Rec): InstallItem => ({
  provider: r.provider,
  project_id: r.project_id,
  title: r.title,
  category: r.category,
  downloads: r.downloads,
  icon: r.icon_url?.startsWith('https://') ? r.icon_url : null,
});

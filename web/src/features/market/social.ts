// Marketplace social data as TanStack Query hooks (D-046, packages/core/src/marketSocial.ts): one batched read per
// visible list, a per-add-on cache entry every widget reads, and optimistic votes and watches that roll back on error.
// Kept free of JSX so the Marketplace bar can import the tab counts without loading the pages.

import type { CategoryId } from '@h0/core/marketCatalog';
import { listCollections } from '@h0/core/marketPresets';
import {
  type AddonKey,
  getItemSocial,
  getSocial,
  listWatches,
  type Social,
  type SocialProvider,
  socialItems,
  unwatch,
  vote,
  watch,
} from '@h0/core/marketSocial';
import { toast } from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export const socialKey = (k: AddonKey) => ['market', 'social', 'item', k.provider, k.project_id] as const;
const batchRoot = ['market', 'social', 'batch'] as const;
export const watchesKey = ['market', 'social', 'watches'] as const;
export const collectionsKey = ['market', 'collections'] as const;

/** An add-on's key, from what a list row knows (provider defaults to Modrinth, as the catalog does). */
export const keyOf = (provider: string | null | undefined, project_id: string): AddonKey => ({
  provider: (provider ?? 'modrinth') as SocialProvider,
  project_id,
});

/**
 * Votes and watches for one list on screen, in one request (more than 100 are split by the core client). Each answer
 * is also stored per add-on, which is what the widgets read. `available` is false on a panel without these routes.
 */
export function useSocialBatch(keys: readonly AddonKey[]) {
  const qc = useQueryClient();
  const items = socialItems(keys);
  const q = useQuery({
    queryKey: [...batchRoot, items],
    queryFn: async () => {
      const r = await getSocial(keys);
      for (const s of r ?? []) qc.setQueryData(socialKey(s), s);
      return r;
    },
    enabled: keys.length > 0,
    staleTime: 60_000,
    retry: false,
  });
  return {
    available: q.data === undefined ? undefined : q.data !== null,
    pending: q.isPending && keys.length > 0,
  };
}

/** One add-on's votes and watch. `fetch` asks the server (item page); otherwise it reads what a batch stored. */
export function useSocialOf(k: AddonKey | null, fetch = false) {
  return useQuery({
    queryKey: k ? socialKey(k) : ['market', 'social', 'item', 'none'],
    queryFn: () => (k ? getItemSocial(k.provider, k.project_id) : null),
    enabled: !!k && fetch,
    staleTime: 60_000,
    retry: false,
  });
}

/** What a vote does to the numbers, before the server answers. */
export function applyVote(s: Social, v: 1 | -1 | null): Social {
  let { up, down } = s;
  if (s.my_vote === 1) up--;
  if (s.my_vote === -1) down--;
  if (v === 1) up++;
  if (v === -1) down++;
  return { ...s, up, down, score: up - down, my_vote: v };
}

/** What a watch does to the numbers, before the server answers. */
export const applyWatch = (s: Social, on: boolean): Social =>
  s.watching === on ? s : { ...s, watching: on, watchers: Math.max(0, s.watchers + (on ? 1 : -1)) };

/** Up, down, or the same arrow again to take the vote back. */
export const nextVote = (cur: 1 | -1 | null, dir: 1 | -1): 1 | -1 | null => (cur === dir ? null : dir);

function useOptimistic(k: AddonKey) {
  const qc = useQueryClient();
  return {
    async begin(f: (s: Social) => Social) {
      await qc.cancelQueries({ queryKey: socialKey(k) });
      const prev = qc.getQueryData<Social | null>(socialKey(k));
      if (prev) qc.setQueryData(socialKey(k), f(prev));
      return { prev };
    },
    rollback(prev: Social | null | undefined) {
      if (prev) qc.setQueryData(socialKey(k), prev);
    },
    settle(s: Social | undefined) {
      if (s) qc.setQueryData(socialKey(k), s);
      // lists read later ask again; the ones on screen keep the per-add-on answer
      void qc.invalidateQueries({ queryKey: batchRoot, refetchType: 'none' });
    },
  };
}

export function useVote(k: AddonKey) {
  const o = useOptimistic(k);
  return useMutation({
    mutationFn: (v: 1 | -1 | null) => vote(k.provider, k.project_id, v),
    onMutate: (v) => o.begin((s) => applyVote(s, v)),
    onError: (e, _v, ctx) => {
      o.rollback(ctx?.prev);
      toast({ title: 'Your vote wasn’t saved', description: (e as Error).message, tone: 'error' });
    },
    onSuccess: (s) => o.settle(s),
  });
}

export interface WatchMeta {
  category: CategoryId;
  title?: string | null;
  icon_url?: string | null;
}

export function useWatch(k: AddonKey, meta: WatchMeta) {
  const o = useOptimistic(k);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) =>
      on ? watch(k.provider, k.project_id, meta) : unwatch(k.provider, k.project_id),
    onMutate: (on) => o.begin((s) => applyWatch(s, on)),
    onError: (e, _on, ctx) => {
      o.rollback(ctx?.prev);
      toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' });
    },
    onSuccess: (s, on) => {
      o.settle(s);
      toast({
        title: on ? `Watching ${meta.title ?? 'it'}` : `Stopped watching ${meta.title ?? 'it'}`,
        description: on ? 'You get a bell when a new version is out.' : undefined,
        tone: 'ok',
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: watchesKey }),
  });
}

/** Your watched add-ons (null on a panel without the route). */
export const useWatches = (enabled = true) =>
  useQuery({ queryKey: watchesKey, queryFn: listWatches, enabled, staleTime: 60_000, retry: false });

/** Your collections and the public ones (the Collections tab), yours first. */
export function useAllCollections() {
  const mine = useQuery({
    queryKey: [...collectionsKey, 'mine'],
    queryFn: () => listCollections('mine'),
    staleTime: 60_000,
    retry: false,
  });
  const pub = useQuery({
    queryKey: [...collectionsKey, 'public'],
    queryFn: () => listCollections('public'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const seen = new Set<string>();
  const list = [...(mine.data ?? []), ...(pub.data ?? [])].filter((c) => !seen.has(c.id) && seen.add(c.id));
  return { list, pending: mine.isPending || pub.isPending, error: mine.error ?? pub.error };
}

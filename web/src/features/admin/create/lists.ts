// The live lists behind the software step (model.ts `SwLists`): MCJars types, versions and builds of the chosen
// software, marketplace presets, and the owner's other Minecraft servers a proxy can join. Read-only queries.

import { listPresets } from '@h0/core/marketPresets';
import { typeIdOf } from '@h0/core/mcjars';
import { isMinecraftEgg } from '@h0/core/minecraft/commands';
import { isNeverMove } from '@h0/core/moveToH0rizon';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { shortDate, useMcBuilds, useMcTypes, useMcVersions } from '@/features/instances/mcjarsQueries';
import { onH0 } from '../move';
import { useFleet } from '../serverFleet';
import { type Build, type NetServer, type Sw, type SwLists, TILES, type Ver } from './model';
import { reachAddress } from './proxyConfig';

const buildLabel = (
  b: { id: number; name: string; number: number | null; experimental: boolean; created: string | null },
  modded: boolean,
) =>
  [modded ? b.name : `#${b.number ?? b.id}`, b.experimental ? 'beta' : 'stable', shortDate(b.created)]
    .filter(Boolean)
    .join(' · ');

export function useSwLists(
  open: boolean,
  sw: Sw,
  ownerUuid: string | null,
): SwLists & { types: ReturnType<typeof useMcTypes> } {
  const types = useMcTypes(open);
  const typeId = open ? typeIdOf(sw.tile) : null;
  const vq = useMcVersions(sw.start === 'software' ? typeId : null);
  const version = sw.start === 'software' && sw.version ? sw.version : null;
  const bq = useMcBuilds(version ? typeId : null, version);
  const presets = useQuery({
    queryKey: ['market', 'presets', 'wizard'],
    queryFn: () => listPresets({ sort: 'popular' }),
    enabled: open,
    staleTime: 60_000,
    retry: false,
  });
  const fleet = useFleet();

  return useMemo(() => {
    const known = new Set((types.data ?? []).map((t) => t.slug));
    const SW_TILES = types.data ? TILES.filter((t) => known.has(t.id)) : TILES;
    const vers = vq.data ?? [];
    const toVer = (v: (typeof vers)[number], i: number): Ver => ({
      id: v.id,
      date: shortDate(v.created),
      note: i === 0 ? 'Latest' : undefined,
      experimental: v.snapshot,
      kind: v.snapshot ? 'Snapshot' : undefined,
      java: v.java,
    });
    const rel = vers.filter((v) => !v.snapshot);
    const snap = vers.filter((v) => v.snapshot);
    const modded = sw.type === 'modded';
    const builds: Build[] = (bq.data ?? []).map((b) => ({ id: b.id, label: buildLabel(b, modded) }));
    const cards = (presets.data?.presets ?? []).filter((p) => p.kind === 'preset');
    const NETWORK: NetServer[] = ownerUuid
      ? fleet.rows
          .filter(
            ({ s }) =>
              s.owner.uuid === ownerUuid &&
              isMinecraftEgg(s.egg.name) &&
              !isNeverMove(s.uuid) &&
              !!s.allocation,
          )
          .map(({ s, st }) => ({
            id: s.uuid,
            name: s.name,
            software: onH0(s) ? 'H0rizon' : s.egg.name,
            up: st.key === 'running',
            address: s.allocation ? reachAddress(s.allocation, s.node.url) : '',
            startup: s.startup ?? null,
            egg: s.egg.name,
          }))
      : [];
    return {
      types,
      SW_TILES,
      RELEASES: rel.map(toVer),
      SNAPSHOTS: snap.map(toVer),
      BUILDS: builds.map((b) => b.label),
      builds,
      PRESETS: cards.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        by: p.publisher.name,
        software: p.software,
        version: p.version,
        summary: p.summary,
      })),
      presetCards: cards,
      NETWORK,
      loading: {
        versions: vq.isLoading,
        builds: bq.isLoading,
        presets: presets.isLoading,
        network: fleet.q.isLoading,
      },
    };
  }, [
    types,
    vq.data,
    vq.isLoading,
    bq.data,
    bq.isLoading,
    presets.data,
    presets.isLoading,
    fleet.rows,
    fleet.q.isLoading,
    ownerUuid,
    sw.type,
  ]);
}

import { useQueries } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { Select } from '@/components/ui/Select';
import { instancesKey, loadInstances } from '@/features/instances/api';
import { isMultiInstance } from '@/features/instances/model';
import { useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import type { TargetProfile } from './compat';

/**
 * Install targets (MARKETPLACE_PLAN.md §6 TargetPicker): every server you may add files to, and on multi-instance
 * servers each installed instance (installing into a stopped instance is fine; it loads on its next start).
 * Software and version come from `instance.json`; classic servers only have the egg name to go on.
 */
export const canInstallInto = (s: ApiServer) =>
  can(s, 'files.create') && can(s, 'files.read') && can(s, 'files.read-content');

/** Software guess from an egg name; longest names first so "neoforge" isn't read as "forge". */
export function softwareFromEgg(name: string | null | undefined): string | null {
  const n = (name ?? '').toLowerCase();
  for (const s of [
    'neoforge',
    'forge',
    'fabric',
    'quilt',
    'purpur',
    'folia',
    'paper',
    'spigot',
    'velocity',
    'waterfall',
    'bungeecord',
    'vanilla',
  ])
    if (n.includes(s)) return s;
  return null;
}

export const targetKey = (t: Pick<TargetProfile, 'serverId' | 'instance'>) =>
  `${t.serverId}|${t.instance ?? ''}`;

export function useTargets() {
  const servers = useServers();
  const usable = useMemo(
    () => ((servers.data?.data ?? []) as ApiServer[]).filter((s) => canInstallInto(s) && !s.is_suspended),
    [servers.data],
  );
  const multi = useMemo(() => usable.filter((s) => isMultiInstance(s)), [usable]);
  const inst = useQueries({
    queries: multi.map((s) => ({
      queryKey: instancesKey(s.uuid),
      queryFn: () => loadInstances(s.uuid),
      staleTime: 30_000,
      retry: false,
    })),
  });
  const targets = useMemo(() => {
    const out: TargetProfile[] = [];
    for (const s of usable) {
      if (!isMultiInstance(s)) {
        out.push({
          serverId: s.uuid,
          serverName: s.name,
          instance: null,
          root: '/',
          software: softwareFromEgg(s.egg?.name),
          version: null,
          active: true,
        });
        continue;
      }
      const d = inst[multi.indexOf(s)]?.data;
      for (const i of d?.items ?? []) {
        if (!i.meta?.installed) continue;
        out.push({
          serverId: s.uuid,
          serverName: s.name,
          instance: i.slug,
          instanceName: i.meta.name || i.slug,
          root: `/instances/${i.slug}`,
          software: i.meta.software,
          version: i.meta.version,
          active: d?.active === i.slug,
        });
      }
    }
    return out;
  }, [usable, multi, inst]);
  return {
    targets,
    servers: usable,
    pending: servers.isPending || inst.some((q) => q.isPending),
    error: servers.error,
  };
}

const LAST = 'h0.market.target';
const read = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

/** Selected target, remembered per browser; `prefer` (e.g. from `?server=`) wins when it matches. */
export function useSelectedTarget(targets: TargetProfile[], prefer?: string | null) {
  const [key, setKey] = useState<string | null>(() => prefer ?? read());
  const target = useMemo(() => {
    if (!targets.length) return null;
    const exact = targets.find((t) => targetKey(t) === key);
    if (exact) return exact;
    // a server id alone picks its active instance
    const server = key?.split('|')[0];
    return (
      targets.find((t) => t.serverId === server && t.active) ??
      targets.find((t) => t.serverId === server) ??
      targets.find((t) => t.active) ??
      targets[0] ??
      null
    );
  }, [targets, key]);
  const select = useCallback((k: string) => {
    setKey(k);
    try {
      localStorage.setItem(LAST, k);
    } catch {
      /* private mode */
    }
  }, []);
  return [target, select] as const;
}

export function targetLabel(t: TargetProfile) {
  const sw = [t.software, t.version].filter(Boolean).join(' ');
  return t.instance
    ? `${t.serverName} › ${t.instanceName ?? t.instance}${sw ? ` (${sw})` : ''}`
    : `${t.serverName}${sw ? ` (${sw})` : ''}`;
}

export function TargetPicker({
  targets,
  value,
  onChange,
  label = 'Install into',
}: {
  targets: TargetProfile[];
  value: TargetProfile | null;
  onChange: (key: string) => void;
  label?: string;
}) {
  if (!targets.length) return null;
  const groups = new Map<string, TargetProfile[]>();
  for (const t of targets) groups.set(t.serverName, [...(groups.get(t.serverName) ?? []), t]);
  const options = [...groups.entries()].map(([group, ts]) =>
    ts.length === 1 && !ts[0]?.instance
      ? { value: targetKey(ts[0] as TargetProfile), label: targetLabel(ts[0] as TargetProfile) }
      : {
          group,
          options: ts.map((t) => ({
            value: targetKey(t),
            label: `${t.instanceName ?? t.instance}${t.software ? ` · ${t.software} ${t.version ?? ''}` : ''}${t.active ? ' · active' : ''}`,
          })),
        },
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <span className="cap" style={{ whiteSpace: 'nowrap' }}>
        {label}
      </span>
      <Select
        className="inp"
        aria-label={label}
        value={value ? targetKey(value) : ''}
        onChange={onChange}
        options={options}
        placeholder="Choose a server"
      />
    </div>
  );
}

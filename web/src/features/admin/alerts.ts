// "Needs attention": what an admin should look at now, worked out from live data (no alerts store exists in
// Calagopus): unreachable nodes, failed installs and restores, nodes in maintenance, marketplace items waiting.
// Read state is per browser (`h0:admin-read`), as the alerts are recomputed on every load.
import type { IconName } from '@h0/ds';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { useAdminServers, useMarketQueue, useNodesLive } from './api';

export interface Alert {
  id: string;
  tone: 'bad' | 'warn' | 'acc';
  icon: IconName;
  title: string;
  sub: string;
  action: { label: string; to?: string; href?: string; search?: Record<string, string> };
}

const KEY = 'h0:admin-read';
const readSet = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};

export function useAlerts() {
  const nodes = useNodesLive().data ?? [];
  const servers = useAdminServers().data ?? [];
  const queue = useMarketQueue().data;
  const [read, setRead] = useState(readSet);
  const items: Alert[] = [];
  for (const n of nodes) {
    if (!n.stats) {
      const affected = servers.filter((s) => s.node.uuid === n.node.uuid).length;
      items.push({
        id: `node-down:${n.node.uuid}`,
        tone: 'bad',
        icon: 'panel',
        title: `${n.node.name} is unreachable`,
        sub: `${n.node.location.name} · ${affected} ${affected === 1 ? 'server' : 'servers'} affected`,
        action: { label: 'Open node', href: `${CLASSIC}/admin/nodes/${n.node.uuid}` },
      });
    } else if (n.node.maintenance_enabled)
      items.push({
        id: `node-maint:${n.node.uuid}`,
        tone: 'warn',
        icon: 'panel',
        title: `${n.node.name} is in maintenance`,
        sub: 'New servers are not placed on it.',
        action: { label: 'Open node', href: `${CLASSIC}/admin/nodes/${n.node.uuid}` },
      });
  }
  for (const s of servers.filter(
    (x) => x.status === 'install_failed' || x.status === 'backup_restore_failed',
  ))
    items.push({
      id: `${s.status}:${s.uuid}`,
      tone: 'bad',
      icon: 'x',
      title: `${s.status === 'install_failed' ? 'Install failed' : 'Backup restore failed'} on ${s.name}`,
      sub: `Egg ${s.egg.name} · ${s.node.name}`,
      action: { label: 'Open server', to: `/manage/servers/${s.uuid}` },
    });
  if (queue && queue.presets + queue.reports)
    items.push({
      id: `queue:${queue.presets}:${queue.reports}`,
      tone: 'acc',
      icon: 'store',
      title: `${queue.presets + queue.reports} marketplace ${queue.presets + queue.reports === 1 ? 'item' : 'items'} waiting`,
      sub: `${queue.presets} ${queue.presets === 1 ? 'preset' : 'presets'}, ${queue.reports} ${queue.reports === 1 ? 'report' : 'reports'}`,
      action: { label: 'Open queue', href: `${CLASSIC}/admin` },
    });
  const unread = items.filter((i) => !read.has(i.id)).length;
  const markAll = () => {
    const n = new Set([...read, ...items.map((i) => i.id)]);
    setRead(n);
    try {
      localStorage.setItem(KEY, JSON.stringify([...n].slice(-500)));
    } catch {
      /* private mode */
    }
  };
  return { items, unread, read, markAll };
}

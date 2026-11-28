// Admin Ctrl K (design system AdminSearch): the CommandPalette with admin groups — Servers (name, short id,
// IP:port), Users (name, email), Nodes, Eggs, Pages ("Settings › Email") — each row with a `.tt2` type tag.
// Groups the admin may not read are left out (README: results respect permissions).
import { canAdmin } from '@h0/core/permissions';
import { useMemo } from 'react';
import type { PaletteEntry } from '@/shell/CommandPalette';
import { useAdminServers, useAdminUsers, useEggNames, useNodesLive } from './api';
import { SETTINGS_SECTIONS } from './Settings';

const PAGES: { label: string; to: string; adminPerm?: string }[] = [
  { label: 'Overview', to: '/manage' },
  { label: 'Alerts', to: '/manage/alerts' },
  { label: 'Activity', to: '/manage/activity', adminPerm: 'activity.read' },
  { label: 'Servers', to: '/manage/servers', adminPerm: 'servers.read' },
  { label: 'Users', to: '/manage/users', adminPerm: 'users.read' },
  { label: 'Users › Roles', to: '/manage/roles', adminPerm: 'roles.read' },
  { label: 'Users › Sign-in providers', to: '/manage/sign-in-providers', adminPerm: 'oauth-providers.read' },
  { label: 'Nodes', to: '/manage/nodes', adminPerm: 'nodes.read' },
  { label: 'Locations', to: '/manage/locations', adminPerm: 'locations.read' },
  { label: 'Mounts', to: '/manage/mounts', adminPerm: 'mounts.read' },
  { label: 'Databases', to: '/manage/databases', adminPerm: 'database-hosts.read' },
  { label: 'Database agents', to: '/manage/database-agents', adminPerm: 'database-agent-hosts.read' },
  { label: 'Devices', to: '/manage/devices', adminPerm: 'devices.read' },
  { label: 'Networking', to: '/manage/networking', adminPerm: 'nodes.read' },
  { label: 'Assets', to: '/manage/assets', adminPerm: 'assets.read' },
  { label: 'Egg repositories', to: '/manage/egg-repositories', adminPerm: 'egg-repositories.read' },
  { label: 'Egg configurations', to: '/manage/egg-configurations', adminPerm: 'egg-configurations.read' },
  { label: 'Nests & eggs', to: '/manage/eggs', adminPerm: 'nests.read' },
  { label: 'Backups', to: '/manage/backups', adminPerm: 'backup-configurations.read' },
  { label: 'Backups › Policies', to: '/manage/backup-policies', adminPerm: 'system-backup-policies.read' },
  { label: 'System › Health and updates', to: '/manage/system' },
  { label: 'System › Extensions', to: '/manage/extensions', adminPerm: 'extensions.read' },
  { label: 'Settings › Announcements', to: '/manage/announcements', adminPerm: 'announcements.read' },
  { label: 'Marketplace › Queue', to: '/manage/market', adminPerm: 'settings.read' },
  { label: 'Self-serve', to: '/manage/selfserve', adminPerm: 'servers.read' },
  { label: 'Marketplace › Featured', to: '/manage/market/featured', adminPerm: 'settings.read' },
  { label: 'Marketplace › Flags', to: '/manage/market/flags', adminPerm: 'settings.read' },
  {
    label: 'Marketplace › Official presets (make a preset)',
    to: '/manage/market/presets',
    adminPerm: 'settings.read',
  },
  { label: 'Marketplace › Badges', to: '/manage/market/badges', adminPerm: 'settings.read' },
  { label: 'Marketplace › Home layout', to: '/manage/market/layout', adminPerm: 'settings.read' },
  {
    label: 'Marketplace › Sources (CurseForge key)',
    to: '/manage/market/sources',
    adminPerm: 'settings.read',
  },
  ...SETTINGS_SECTIONS.map((s) => ({
    label: `Settings › ${s.label}`,
    to: `/manage/settings/${s.id}`,
    adminPerm: 'settings.read',
  })),
];

export function useAdminPalette(open: boolean): PaletteEntry[] {
  const servers = useAdminServers().data;
  const users = useAdminUsers().data;
  const nodes = useNodesLive().data;
  const eggs = useEggNames().data;
  return useMemo(() => {
    if (!open) return [];
    const out: PaletteEntry[] = [];
    if (canAdmin('servers.read'))
      for (const s of servers ?? [])
        out.push({
          id: `s:${s.uuid}`,
          group: 'Servers',
          label: s.name,
          sub: [
            s.uuid_short,
            s.allocation ? `${s.allocation.ip_alias || s.allocation.ip}:${s.allocation.port}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          icon: 'box',
          tag: 'Server',
          to: `/manage/servers/${s.uuid}`,
        });
    if (canAdmin('users.read'))
      for (const u of users ?? [])
        out.push({
          id: `u:${u.uuid}`,
          group: 'Users',
          label: u.username,
          sub: u.email,
          icon: 'users',
          tag: 'User',
          to: `/manage/users/${u.uuid}`,
        });
    if (canAdmin('nodes.read'))
      for (const n of nodes ?? [])
        out.push({
          id: `n:${n.node.uuid}`,
          group: 'Nodes',
          label: n.node.name,
          sub: `${n.node.location.name}${n.stats ? '' : ' · not answering'}`,
          icon: 'panel',
          tag: 'Node',
          to: `/manage/nodes/${n.node.uuid}`,
        });
    if (canAdmin('nests.read'))
      for (const e of eggs?.eggs ?? [])
        out.push({
          id: `e:${e.uuid}`,
          group: 'Eggs',
          label: e.name,
          sub: e.nestName,
          icon: 'layers',
          tag: 'Egg',
          to: `/manage/eggs/${e.nest}/${e.uuid}`,
        });
    for (const p of PAGES)
      if (!p.adminPerm || canAdmin(p.adminPerm))
        out.push({
          id: `p:${p.to}`,
          group: 'Pages',
          label: p.label,
          icon: p.label.startsWith('Settings') ? 'gear' : 'list',
          tag: 'Page',
          to: p.to,
        });
    return out;
  }, [open, servers, users, nodes, eggs]);
}

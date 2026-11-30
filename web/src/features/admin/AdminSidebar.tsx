// AdminSidebar, the "Inset" direction (owner, 2026-11-27; outside the design system like All servers and the
// Create server dialog, styles in adminShell.css): the area switcher, a node health card, Overview / Alerts /
// Activity, the Manage, H0rizon and Platform groups with sections that fold open, and the account row. `mini` is
// the icon-only sidebar (Ctrl B): labels stay for screen readers and a section opens its first page. Sections the
// admin may not see are left out.

import { canAdmin } from '@h0/core/permissions';
import { Menu, useTheme } from '@h0/ds';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import {
  Activity,
  Archive,
  Bell,
  Box,
  ChevronRight,
  ChevronsUpDown,
  Egg,
  Gauge,
  List,
  type LucideIcon,
  Server,
  Settings,
  SquarePlus,
  Store,
  Users,
} from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';
import { BrandMark } from '@/api/branding';
import { useAccount } from '@/api/queries';
import { useLogout } from '@/features/auth/session';
import { accountMenuItems } from '@/shell/accountMenu';
import { useAlerts } from './alerts';
import { useAdminStats, useH0Version, useMarketQueue, useNodesLive } from './api';
import { SETTINGS_SECTIONS } from './Settings';

interface Sub {
  label: string;
  to: string;
  search?: Record<string, string>;
  count?: number;
  warn?: boolean;
}
interface Item {
  id: string;
  label: string;
  icon: LucideIcon;
  to?: string;
  adminPerm?: string;
  count?: number;
  dot?: 'bad' | 'warn';
  queue?: number;
  sub?: Sub[];
}

export function useNodeHealth() {
  const nodes = useNodesLive().data ?? [];
  const ok = nodes.filter((n) => n.stats && !n.node.maintenance_enabled).length;
  const bad = nodes.filter((n) => !n.stats).length;
  const warn = nodes.length - ok - bad;
  return { total: nodes.length, ok, warn, bad };
}

export function AdminSidebar({ mini = false }: { mini?: boolean }) {
  const loc = useLocation();
  const router = useRouter();
  const stats = useAdminStats().data;
  const queue = useMarketQueue().data;
  const health = useNodeHealth();
  const alerts = useAlerts();
  const groups: { label?: string; items: Item[] }[] = [
    {
      items: [
        { id: 'overview', label: 'Overview', icon: Gauge, to: '/manage' },
        {
          id: 'alerts',
          label: 'Alerts',
          icon: Bell,
          to: '/manage/alerts',
          dot: alerts.unread ? 'bad' : undefined,
        },
        { id: 'activity', label: 'Activity', icon: List, to: '/manage/activity', adminPerm: 'activity.read' },
      ],
    },
    {
      label: 'Manage',
      items: [
        {
          id: 'servers',
          label: 'Servers',
          icon: Box,
          adminPerm: 'servers.read',
          to: '/manage/servers',
          // one item, no sub-tabs (owner, 2026-11-25): the page's sentence and filters cover Install failed,
          // Suspended and Transfers
          count: stats?.servers,
        },
        {
          id: 'users',
          label: 'Users',
          icon: Users,
          adminPerm: 'users.read',
          count: stats?.users,
          sub: [
            { label: 'All users', to: '/manage/users', count: stats?.users },
            { label: 'Roles', to: '/manage/roles' },
            { label: 'Sign-in providers', to: '/manage/sign-in-providers' },
          ],
        },
        {
          id: 'infra',
          label: 'Infrastructure',
          icon: Server,
          adminPerm: 'nodes.read',
          dot: health.bad || health.warn ? 'warn' : undefined,
          sub: [
            {
              label: 'Nodes',
              to: '/manage/nodes',
              count: health.total || undefined,
              warn: !!(health.bad || health.warn),
            },
            { label: 'Locations', to: '/manage/locations' },
            { label: 'Databases', to: '/manage/databases' },
            { label: 'Database agents', to: '/manage/database-agents' },
            { label: 'Mounts', to: '/manage/mounts' },
            { label: 'Devices', to: '/manage/devices' },
            { label: 'Networking', to: '/manage/networking' },
          ],
        },
        {
          id: 'software',
          label: 'Software',
          icon: Egg,
          adminPerm: 'nests.read',
          sub: [
            { label: 'Nests & eggs', to: '/manage/eggs' },
            { label: 'Egg repositories', to: '/manage/egg-repositories' },
            { label: 'Egg configurations', to: '/manage/egg-configurations' },
          ],
        },
        {
          id: 'backups',
          label: 'Backups',
          icon: Archive,
          adminPerm: 'backup-configurations.read',
          sub: [
            { label: 'Storage targets', to: '/manage/backups' },
            { label: 'Policies', to: '/manage/backup-policies' },
          ],
        },
      ],
    },
    {
      label: 'H0rizon',
      items: [
        {
          id: 'market',
          label: 'Marketplace',
          icon: Store,
          adminPerm: 'settings.read',
          queue: queue ? queue.presets + queue.reports : undefined,
          sub: [
            {
              label: 'Moderation',
              to: '/manage/market',
              count: queue ? queue.presets + queue.reports : undefined,
            },
            { label: 'Official presets', to: '/manage/market/presets' },
            { label: 'Featured', to: '/manage/market/featured' },
            { label: 'Badges', to: '/manage/market/badges' },
            { label: 'Home layout', to: '/manage/market/layout' },
            { label: 'Flags', to: '/manage/market/flags' },
            { label: 'Sources', to: '/manage/market/sources' },
          ],
        },
        {
          id: 'selfserve',
          label: 'Self-serve',
          icon: SquarePlus,
          to: '/manage/selfserve',
          adminPerm: 'servers.read',
        },
      ],
    },
    {
      label: 'Platform',
      items: [
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
          adminPerm: 'settings.read',
          sub: [
            ...SETTINGS_SECTIONS.map((x) => ({ label: x.label, to: `/manage/settings/${x.id}` })),
            { label: 'Announcements', to: '/manage/announcements' },
          ],
        },
        {
          id: 'system',
          label: 'System',
          icon: Activity,
          sub: [
            { label: 'Health and updates', to: '/manage/system' },
            { label: 'Extensions', to: '/manage/extensions' },
            { label: 'Assets', to: '/manage/assets' },
          ],
        },
      ],
    },
  ];
  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.adminPerm || canAdmin(i.adminPerm)) }))
    .filter((g) => g.items.length);
  const isCur = (to: string, search?: Record<string, string>) => {
    if (to === '/manage' || to === '/manage/market') return loc.pathname === to;
    if (search?.state)
      return loc.pathname === to && (loc.search as { state?: string }).state === search.state;
    if (to === '/manage/servers')
      return loc.pathname.startsWith(to) && !(loc.search as { state?: string }).state;
    // a whole path segment: /manage/settings/email must not light up …/email-templates
    return loc.pathname === to || loc.pathname.startsWith(`${to}/`);
  };
  const curSection = visible
    .flatMap((g) => g.items)
    .find((i) => i.sub?.some((s) => isCur(s.to, s.search)))?.id;
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem('h0:admin-open') ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string, to?: boolean) => {
    const n = new Set(open);
    if (to ?? !n.has(id)) n.add(id);
    else n.delete(id);
    setOpen(n);
    try {
      localStorage.setItem('h0:admin-open', JSON.stringify([...n]));
    } catch {
      /* private mode */
    }
  };
  // Up and Down move between rows; Left and Right fold a section
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.ai-it')].filter(
      (r) => !r.closest('[inert]'),
    );
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
    }
    const id = rows[i]?.dataset.sec;
    if (id && !mini && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      toggle(id, e.key === 'ArrowRight');
    }
  };
  const nodesSentence = `Nodes: ${health.ok} online, ${health.warn} degraded, ${health.bad} offline. Open nodes`;
  return (
    <div className="ai-sb">
      <AreaSwitch />
      <Link to="/manage/nodes" className="ai-health">
        <span className="h0-sr">{nodesSentence}</span>
        <span className="ai-hrow" aria-hidden="true">
          <b>
            {health.total} {health.total === 1 ? 'node' : 'nodes'}
          </b>
          <span className="ai-grow" />
          <i className="ai-dot ok" />
          {health.ok}
          <i className="ai-dot warn" />
          {health.warn}
          <i className="ai-dot bad" />
          {health.bad}
        </span>
        <span className="ai-hbar" aria-hidden="true">
          {health.ok ? <i className="ok" style={{ flex: health.ok }} /> : null}
          {health.warn ? <i className="warn" style={{ flex: health.warn }} /> : null}
          {health.bad ? <i className="bad" style={{ flex: health.bad }} /> : null}
          {health.total ? null : <i />}
        </span>
      </Link>
      <nav className="ai-nav" aria-label="Admin" onKeyDown={keys}>
        {visible.map((g) => (
          <div key={g.label ?? 'top'} className="ai-group">
            {g.label ? <div className="ai-gl">{g.label}</div> : null}
            {g.items.map((it) => {
              const I = it.icon;
              const dot = it.dot ? (
                <i
                  className={`ai-dot ${it.dot}`}
                  role="img"
                  aria-label={it.dot === 'bad' ? 'Unread' : 'Needs attention'}
                />
              ) : null;
              if (!it.sub) {
                const cur = isCur(it.to ?? '');
                return (
                  <Link
                    key={it.id}
                    to={it.to as never}
                    activeOptions={{ exact: true }}
                    className="ai-it"
                    title={mini ? it.label : undefined}
                    aria-current={cur ? 'page' : undefined}
                  >
                    <I aria-hidden />
                    <span className="ai-l">{it.label}</span>
                    {dot || it.count !== undefined ? (
                      <span className="ai-tl">{dot ?? <span className="ai-cnt">{it.count}</span>}</span>
                    ) : null}
                  </Link>
                );
              }
              const expanded = open.has(it.id) || curSection === it.id;
              const first = it.sub[0];
              return (
                <div key={it.id} className="ai-sec">
                  <button
                    type="button"
                    className="ai-it"
                    data-sec={it.id}
                    title={mini ? it.label : undefined}
                    aria-current={mini && curSection === it.id ? 'page' : undefined}
                    aria-expanded={mini ? undefined : expanded}
                    onClick={() =>
                      mini && first
                        ? void router.navigate({
                            to: first.to as never,
                            search: (first.search ?? {}) as never,
                          })
                        : toggle(it.id, !expanded)
                    }
                  >
                    <I aria-hidden />
                    <span className="ai-l">{it.label}</span>
                    <span className="ai-tl">
                      {it.queue ? (
                        <span className="ai-q">
                          {it.queue}
                          <span className="h0-sr"> waiting</span>
                        </span>
                      ) : null}
                      {!expanded ? dot : null}
                      {it.count !== undefined ? <span className="ai-cnt">{it.count}</span> : null}
                      <ChevronRight className="ai-chev" aria-hidden />
                    </span>
                  </button>
                  <div className="ai-fold" data-open={expanded && !mini ? '' : undefined}>
                    <div className="ai-subs" inert={!expanded || mini}>
                      {it.sub.map((s) => (
                        <Link
                          key={s.label}
                          to={s.to as never}
                          search={(s.search ?? {}) as never}
                          activeOptions={{ exact: true, includeSearch: true }}
                          className="ai-it"
                          aria-current={isCur(s.to, s.search) ? 'page' : undefined}
                        >
                          <span className="ai-l">{s.label}</span>
                          {s.count !== undefined ? (
                            <span className={`ai-tl ai-cnt${s.warn ? ' warn' : ''}`}>{s.count}</span>
                          ) : null}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </nav>
      <AdminAccount unread={alerts.unread} />
    </div>
  );
}

/** The top row: which area you are in (Admin), with the panel and the marketplace one click away. */
function AreaSwitch() {
  const router = useRouter();
  const ver = useH0Version();
  return (
    <Menu
      align="start"
      items={[
        { kind: 'label', label: 'Switch to' },
        { kind: 'radio', label: 'Admin', checked: true, onSelect: () => undefined },
        { kind: 'radio', label: 'Panel', checked: false, onSelect: () => void router.navigate({ to: '/' }) },
        {
          kind: 'radio',
          label: 'Marketplace',
          checked: false,
          onSelect: () => void router.navigate({ to: '/market' as never }),
        },
      ]}
      trigger={
        <button type="button" className="ai-row">
          <span className="ai-logo" aria-hidden="true">
            <BrandMark size={20} />
          </span>
          <span className="ai-who">
            <b>H0rizon</b>
            <small>Admin{ver ? ` · ${ver}` : ''}</small>
          </span>
          <ChevronsUpDown className="ai-ud" aria-hidden />
        </button>
      }
    />
  );
}

function AdminAccount({ unread }: { unread: number }) {
  const me = useAccount().data;
  const router = useRouter();
  const logout = useLogout();
  const { choice, setChoice } = useTheme();
  const name = me?.username ?? '';
  const role = me?.admin ? 'Owner' : (me?.role?.name ?? 'Staff');
  const ini =
    name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  return (
    <Menu
      side="top"
      align="start"
      items={accountMenuItems({
        name,
        email: me?.email,
        role,
        admin: true,
        choice,
        setChoice,
        go: (to) => void router.navigate({ to: to as never }),
        profileTo: me?.uuid ? `/market/creators/h0rizon/${me.uuid}` : undefined,
        extra: [
          { label: 'Back to the panel', icon: 'home', onSelect: () => void router.navigate({ to: '/' }) },
        ],
        logout: () => void logout(),
      })}
      trigger={
        <button type="button" className="ai-row ai-acc">
          <span className="ai-av" aria-hidden="true">
            {ini}
            {unread ? <i /> : null}
          </span>
          <span className="ai-who">
            <b>{name}</b>
            <small>{role}</small>
            {unread ? <span className="h0-sr">, {unread} unread alerts</span> : null}
          </span>
          <ChevronsUpDown className="ai-ud" aria-hidden />
        </button>
      }
    />
  );
}

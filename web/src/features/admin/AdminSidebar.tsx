// AdminSidebar (design system AdminSidebar): node health header, Overview / Alerts / Activity, the Manage, H0rizon
// and Platform groups with sections that fold open, and the account row. Pages the new admin hasn't built yet
// open the classic admin (marked with the out icon); sections the admin may not see are left out.

import { canAdmin } from '@h0/core/permissions';
import { Icon, type IconName, Menu, useTheme } from '@h0/ds';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { type KeyboardEvent, useState } from 'react';
import { useAccount } from '@/api/queries';
import { CLASSIC } from '@/app/handoff';
import { useLogout } from '@/features/auth/session';
import { accountMenuItems } from '@/shell/accountMenu';
import { useAlerts } from './alerts';
import { useAdminServers, useAdminStats, useH0Version, useMarketQueue, useNodesLive } from './api';
import { SETTINGS_SECTIONS } from './Settings';

interface Sub {
  label: string;
  to: string;
  search?: Record<string, string>;
  classic?: boolean;
  count?: number;
  warn?: boolean;
}
interface Item {
  id: string;
  label: string;
  icon: IconName;
  to?: string;
  classic?: boolean;
  adminPerm?: string;
  count?: number;
  dot?: 'dt' | 'wdt';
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

export function AdminSidebar() {
  const loc = useLocation();
  const stats = useAdminStats().data;
  const queue = useMarketQueue().data;
  const h0ver = useH0Version();
  const servers = useAdminServers().data ?? [];
  const health = useNodeHealth();
  const alerts = useAlerts();
  const failed = servers.filter((s) => s.status === 'install_failed').length;
  const suspended = servers.filter((s) => s.is_suspended).length;
  const moving = servers.filter((s) => s.is_transferring).length;
  const groups: { label?: string; items: Item[] }[] = [
    {
      items: [
        { id: 'overview', label: 'Overview', icon: 'gauge', to: '/manage' },
        {
          id: 'alerts',
          label: 'Alerts',
          icon: 'bell',
          to: '/manage/alerts',
          dot: alerts.unread ? 'dt' : undefined,
        },
        {
          id: 'activity',
          label: 'Activity',
          icon: 'list',
          to: '/manage/activity',
          adminPerm: 'activity.read',
        },
      ],
    },
    {
      label: 'Manage',
      items: [
        {
          id: 'servers',
          label: 'Servers',
          icon: 'box',
          adminPerm: 'servers.read',
          count: stats?.servers,
          sub: [
            { label: 'All servers', to: '/manage/servers', count: stats?.servers },
            {
              label: 'Install failed',
              to: '/manage/servers',
              search: { state: 'install_failed' },
              count: failed || undefined,
            },
            {
              label: 'Suspended',
              to: '/manage/servers',
              search: { state: 'suspended' },
              count: suspended || undefined,
            },
            {
              label: 'Transfers',
              to: '/manage/servers',
              search: { state: 'transferring' },
              count: moving || undefined,
            },
          ],
        },
        {
          id: 'users',
          label: 'Users',
          icon: 'users',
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
          icon: 'panel',
          adminPerm: 'nodes.read',
          dot: health.bad || health.warn ? 'wdt' : undefined,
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
          ],
        },
        {
          id: 'software',
          label: 'Software',
          icon: 'spark',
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
          icon: 'archive',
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
          icon: 'store',
          adminPerm: 'settings.read',
          queue: queue ? queue.presets + queue.reports : undefined,
          sub: [
            {
              label: 'Queue',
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
          icon: 'plus-sq',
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
          icon: 'gear',
          adminPerm: 'settings.read',
          sub: [
            ...SETTINGS_SECTIONS.map((x) => ({ label: x.label, to: `/manage/settings/${x.id}` })),
            { label: 'Announcements', to: '/manage/announcements' },
          ],
        },
        {
          id: 'system',
          label: 'System',
          icon: 'bulb',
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
    .find((i) => i.sub?.some((s) => !s.classic && isCur(s.to, s.search)))?.id;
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
  // Up and Down move between rows; Left and Right fold a section (README)
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('.asb-it, .asb-sub a')];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
    }
    const id = rows[i]?.dataset.sec;
    if (id && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      toggle(id, e.key === 'ArrowRight');
    }
  };
  const nodesSentence = `Nodes: ${health.ok} online, ${health.warn} degraded, ${health.bad} offline. Open nodes`;
  return (
    <aside className="asb">
      <Link to="/manage/nodes" className="asb-hd">
        <div className="row">
          <b>Admin</b>
          <span className="ver">H0rizon{h0ver ? ` ${h0ver}` : ''}</span>
        </div>
        <span className="h0-sr">{nodesSentence}</span>
        <div className="nh-bar" aria-hidden="true">
          {health.ok ? <i className="ok" style={{ flex: health.ok }} /> : null}
          {health.warn ? <i className="wn" style={{ flex: health.warn }} /> : null}
          {health.bad ? <i className="bd" style={{ flex: health.bad }} /> : null}
        </div>
        <div className="nh-lg" aria-hidden="true">
          <span>
            <em>{health.total}</em> {health.total === 1 ? 'node' : 'nodes'}
          </span>
          <span className="sp" />
          <span>
            <i className="ok" />
            {health.ok}
          </span>
          <span>
            <i className="wn" />
            {health.warn}
          </span>
          <span>
            <i className="bd" />
            {health.bad}
          </span>
        </div>
      </Link>
      <nav className="asb-nav" aria-label="Admin" onKeyDown={keys}>
        {visible.map((g) => (
          <div key={g.label ?? 'top'} className="h0-contents">
            {g.label ? <div className="asb-lb">{g.label}</div> : null}
            {g.items.map((it) => {
              if (!it.sub) {
                const tail = it.dot ? (
                  <span className="tl2">
                    <span
                      className={it.dot}
                      role="img"
                      aria-label={it.dot === 'dt' ? 'Unread' : 'Needs attention'}
                    />
                  </span>
                ) : it.queue ? (
                  <span className="tl2">
                    <span className="q">
                      {it.queue}
                      <span className="h0-sr"> waiting</span>
                    </span>
                  </span>
                ) : it.classic ? (
                  <span className="tl2">
                    <Icon name="out" size={12} label="Opens the classic admin" />
                  </span>
                ) : null;
                return it.classic ? (
                  <a key={it.id} href={it.to} className="asb-it">
                    <Icon name={it.icon} size={16} />
                    {it.label}
                    {tail}
                  </a>
                ) : (
                  <Link
                    key={it.id}
                    to={it.to as never}
                    activeOptions={{ exact: true }}
                    className="asb-it"
                    aria-current={isCur(it.to ?? '') ? 'page' : undefined}
                  >
                    <Icon name={it.icon} size={16} />
                    {it.label}
                    {tail}
                  </Link>
                );
              }
              const expanded = open.has(it.id) || curSection === it.id;
              return (
                <div key={it.id} className="h0-contents">
                  <button
                    type="button"
                    className="asb-it"
                    data-sec={it.id}
                    aria-expanded={expanded}
                    onClick={() => toggle(it.id, !expanded)}
                  >
                    <Icon name={it.icon} size={16} />
                    {it.label}
                    <span className="tl2">
                      {it.queue ? (
                        <span className="q">
                          {it.queue}
                          <span className="h0-sr"> waiting</span>
                        </span>
                      ) : null}
                      {!expanded && it.dot ? (
                        <span className={it.dot} role="img" aria-label="Needs attention" />
                      ) : null}
                      {it.count !== undefined ? it.count : null}
                      <Icon name="chevr" size={14} />
                    </span>
                  </button>
                  {expanded ? (
                    <div className="asb-sub">
                      {it.sub.map((s) =>
                        s.classic ? (
                          <a key={s.label} href={s.to}>
                            {s.label}
                            <small>
                              {s.warn ? (
                                <span className="wdt" role="img" aria-label="Needs attention" />
                              ) : null}
                              <Icon name="out" size={12} label="Opens the classic admin" />
                            </small>
                          </a>
                        ) : (
                          <Link
                            key={s.label}
                            to={s.to as never}
                            search={(s.search ?? {}) as never}
                            activeOptions={{ exact: true, includeSearch: true }}
                            aria-current={isCur(s.to, s.search) ? 'page' : undefined}
                          >
                            {s.label}
                            {s.count !== undefined ? <small>{s.count}</small> : null}
                          </Link>
                        ),
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </nav>
      <AdminAccount unread={alerts.unread} />
    </aside>
  );
}

function AdminAccount({ unread }: { unread: number }) {
  const me = useAccount().data;
  const router = useRouter();
  const logout = useLogout();
  const { choice, setChoice } = useTheme();
  const name = me?.username ?? '';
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
        role: me?.admin ? 'Owner' : (me?.role?.name ?? 'Staff'),
        admin: true,
        choice,
        setChoice,
        go: (to) => void router.navigate({ to: to as never }),
        profileTo: me?.uuid ? `/market/creators/h0rizon/${me.uuid}` : undefined,
        extra: [
          { label: 'Back to the panel', icon: 'home', onSelect: () => void router.navigate({ to: '/' }) },
        ],
        classicLabel: 'Open classic admin',
        classicHref: `${CLASSIC}/admin`,
        logout: () => void logout(),
      })}
      trigger={
        <button type="button" className="asb-acc">
          <span className="av" aria-hidden="true">
            {ini}
            {unread ? <i /> : null}
          </span>
          <span>
            <b>{name}</b>
            <small>{me?.admin ? 'Owner' : (me?.role?.name ?? 'Staff')}</small>
            {unread ? <span className="h0-sr">, {unread} unread alerts</span> : null}
          </span>
          <Icon name="chev" size={14} />
        </button>
      }
    />
  );
}

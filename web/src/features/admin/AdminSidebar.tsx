// AdminSidebar (redesigned 2026-11-23, D-039, shadcn sidebar look inside `.h0-shad`; the data and rules are the design
// system AdminSidebar's): a "Jump to" search (the command palette), the node health card, Overview / Alerts / Activity,
// the Manage, H0rizon and Platform groups with sections that fold open, and the account row. It folds to an icon rail
// (chrome.ts, Ctrl/⌘ B) with tooltips; a folded section's icon opens its first page. Sections the admin may not see
// are left out.

import { canAdmin } from '@h0/core/permissions';
import { Icon, type IconName, Menu, useTheme } from '@h0/ds';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { ChevronRight, ChevronsUpDown, Search } from 'lucide-react';
import { type KeyboardEvent, type ReactElement, useState } from 'react';
import { useAccount } from '@/api/queries';
import { useLogout } from '@/features/auth/session';
import { accountMenuItems } from '@/shell/accountMenu';
import { useAlerts } from './alerts';
import { useAdminServers, useAdminStats, useH0Version, useMarketQueue, useNodesLive } from './api';
import { useAdminChrome } from './chrome';
import { SETTINGS_SECTIONS } from './Settings';
import { cn } from './ui/cn';
import { Kbd } from './ui/kbd';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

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
  icon: IconName;
  to?: string;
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

export function AdminSidebar({ onSearch, sheet }: { onSearch: () => void; sheet?: boolean }) {
  const loc = useLocation();
  // the phone sheet always shows the full tree
  const rail = useAdminChrome((x) => x.rail) && !sheet;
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
  // Up and Down move between rows; Left and Right fold a section (README)
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const rows = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('.asb-it, .h0-asb2-sub[data-open] .asb-sub a'),
    ];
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
  const tip = (label: string, el: ReactElement) =>
    rail ? (
      <Tooltip key={label}>
        <TooltipTrigger asChild>{el}</TooltipTrigger>
        <TooltipContent side="right" className="h0-shad">
          {label}
        </TooltipContent>
      </Tooltip>
    ) : (
      el
    );
  const badge = (n?: number, tone: 'mute' | 'accent' = 'mute') =>
    n ? (
      <span
        className={cn(
          'ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 tabular-nums',
          tone === 'accent' ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'text-muted-foreground',
        )}
      >
        {n}
      </span>
    ) : null;
  const row =
    'asb-it group/it relative flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13.5px] text-sidebar-foreground/80 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground';
  return (
    <TooltipProvider delayDuration={200}>
      <aside className="asb h0-shad h0-asb2" data-rail={rail ? '' : undefined}>
        <div className="flex flex-col gap-2 px-2 pt-2.5">
          {tip(
            'Search',
            <button type="button" className="h0-asb2-jump" onClick={onSearch}>
              <Search className="size-4 shrink-0" />
              <span className="h0-asb2-txt grow truncate text-left">Jump to…</span>
              <Kbd className="h0-asb2-txt">{mac ? '⌘K' : 'Ctrl K'}</Kbd>
            </button>,
          )}
          {tip(
            nodesSentence,
            <Link to="/manage/nodes" className="h0-asb2-health">
              <span className="h0-sr">{nodesSentence}</span>
              <span className="h0-asb2-txt flex items-center justify-between text-xs" aria-hidden="true">
                <span className="font-medium text-sidebar-foreground">
                  {health.total} {health.total === 1 ? 'node' : 'nodes'}
                </span>
                <span className="text-muted-foreground">H0rizon{h0ver ? ` ${h0ver}` : ''}</span>
              </span>
              <span
                className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
                aria-hidden="true"
              >
                {health.ok ? <i className="h-full bg-success" style={{ flex: health.ok }} /> : null}
                {health.warn ? <i className="h-full bg-warning" style={{ flex: health.warn }} /> : null}
                {health.bad ? <i className="h-full bg-destructive" style={{ flex: health.bad }} /> : null}
              </span>
              <span className="h0-asb2-txt flex gap-3 text-[11px] text-muted-foreground" aria-hidden="true">
                <span className="inline-flex items-center gap-1">
                  <i className="size-1.5 rounded-full bg-success" />
                  {health.ok} online
                </span>
                {health.warn ? (
                  <span className="inline-flex items-center gap-1">
                    <i className="size-1.5 rounded-full bg-warning" />
                    {health.warn} degraded
                  </span>
                ) : null}
                {health.bad ? (
                  <span className="inline-flex items-center gap-1">
                    <i className="size-1.5 rounded-full bg-destructive" />
                    {health.bad} offline
                  </span>
                ) : null}
              </span>
            </Link>,
          )}
        </div>
        <nav className="h0-asb2-nav" aria-label="Admin" onKeyDown={keys}>
          {visible.map((g) => (
            <div key={g.label ?? 'top'} className="flex flex-col gap-px">
              {g.label ? <div className="h0-asb2-lb">{g.label}</div> : null}
              {g.items.map((it) => {
                const icon = <Icon name={it.icon} size={16} />;
                if (!it.sub) {
                  return tip(
                    it.label,
                    <Link
                      key={it.id}
                      to={it.to as never}
                      activeOptions={{ exact: true }}
                      className={row}
                      aria-current={isCur(it.to ?? '') ? 'page' : undefined}
                      aria-label={rail ? it.label : undefined}
                    >
                      {icon}
                      <span className="h0-asb2-txt grow truncate">{it.label}</span>
                      {it.dot ? (
                        <span
                          className={cn('h0-asb2-dot', it.dot === 'dt' ? 'bg-destructive' : 'bg-warning')}
                          role="img"
                          aria-label={it.dot === 'dt' ? 'Unread' : 'Needs attention'}
                        />
                      ) : it.queue ? (
                        <span className="h0-asb2-txt ml-auto">
                          {badge(it.queue, 'accent')}
                          <span className="h0-sr"> waiting</span>
                        </span>
                      ) : null}
                    </Link>,
                  );
                }
                const expanded = !rail && (open.has(it.id) || curSection === it.id);
                const active = curSection === it.id;
                if (rail)
                  return tip(
                    it.label,
                    <Link
                      key={it.id}
                      to={it.sub[0]?.to as never}
                      search={(it.sub[0]?.search ?? {}) as never}
                      className={row}
                      aria-label={it.label}
                      aria-current={active ? 'page' : undefined}
                    >
                      {icon}
                      {it.dot || it.queue ? (
                        <span
                          className={cn('h0-asb2-dot', it.queue ? 'bg-sidebar-primary' : 'bg-warning')}
                          aria-hidden="true"
                        />
                      ) : null}
                    </Link>,
                  );
                return (
                  <div key={it.id} className="flex flex-col">
                    <button
                      type="button"
                      className={cn(row, active && 'text-sidebar-foreground')}
                      data-sec={it.id}
                      aria-expanded={expanded}
                      onClick={() => toggle(it.id, !expanded)}
                    >
                      {icon}
                      <span className="grow truncate">{it.label}</span>
                      {it.queue ? (
                        <span>
                          {badge(it.queue, 'accent')}
                          <span className="h0-sr"> waiting</span>
                        </span>
                      ) : null}
                      {!expanded && it.dot ? (
                        <span className="h0-asb2-dot bg-warning" role="img" aria-label="Needs attention" />
                      ) : null}
                      {it.count !== undefined ? (
                        <span className="text-xs text-muted-foreground tabular-nums">{it.count}</span>
                      ) : null}
                      <ChevronRight
                        className={cn(
                          'size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
                          expanded && 'rotate-90',
                        )}
                      />
                    </button>
                    <div className="h0-asb2-sub" data-open={expanded ? '' : undefined}>
                      <div className="asb-sub">
                        {it.sub.map((sub) => (
                          <Link
                            key={sub.label}
                            to={sub.to as never}
                            search={(sub.search ?? {}) as never}
                            activeOptions={{ exact: true, includeSearch: true }}
                            aria-current={isCur(sub.to, sub.search) ? 'page' : undefined}
                            tabIndex={expanded ? undefined : -1}
                          >
                            <span className="grow truncate">{sub.label}</span>
                            {sub.count !== undefined ? (
                              <small className={cn(sub.warn && 'text-warning')}>{sub.count}</small>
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
        <AdminAccount unread={alerts.unread} rail={rail} />
      </aside>
    </TooltipProvider>
  );
}

function AdminAccount({ unread, rail }: { unread: number; rail: boolean }) {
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
  const role = me?.admin ? 'Owner' : (me?.role?.name ?? 'Staff');
  return (
    <Menu
      side={rail ? 'right' : 'top'}
      align={rail ? 'end' : 'start'}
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
        <button type="button" className="h0-asb2-acc" aria-label={rail ? `${name}, ${role}` : undefined}>
          <span
            className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-xs font-semibold"
            aria-hidden="true"
          >
            {ini}
            {unread ? (
              <i className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-sidebar" />
            ) : null}
          </span>
          <span className="h0-asb2-txt flex min-w-0 grow flex-col text-left">
            <b className="truncate text-[13px] font-medium">{name}</b>
            <small className="truncate text-xs text-muted-foreground">{role}</small>
            {unread ? <span className="h0-sr">, {unread} unread alerts</span> : null}
          </span>
          <ChevronsUpDown className="h0-asb2-txt size-4 shrink-0 text-muted-foreground" />
        </button>
      }
    />
  );
}

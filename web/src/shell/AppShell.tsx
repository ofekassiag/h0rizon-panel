// The signed-in frame, Variant 9 (owner 2026-11-28, outside the design system; DESIGN_GAPS): title strip with a
// breadcrumb → tab bar (server switcher, tabs; on Marketplace the market's own bar) fused with the rail → page →
// status bar with the profile picture in a notch. Phones (<860px): strip, scrolling tab strip, bottom nav.
// Signed-out visitors go to /login?next=…; account gates (email, 2FA) come first.

import { ApiError } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { bytes, uptime } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { hasAdmin } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Menu,
  type MenuEntry,
  RichDialog,
  toast,
  useHoverGlide,
  useSlider,
  useTheme,
} from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useLocation, useRouter } from '@tanstack/react-router';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { BrandMark } from '@/api/branding';
import { mcStatusQuery, useSelfServeQuota } from '@/api/h0rizon';
import { useAccount, useServers } from '@/api/queries';
import { AdminContent } from '@/features/admin/AdminShell';
import { AlertsBell } from '@/features/admin/AlertsBell';
import { useAdminPalette } from '@/features/admin/palette';
import { TwoFactorGate, VerifyEmailGate } from '@/features/auth/AccountGates';
import { clearRemember, sessionShouldEnd } from '@/features/auth/remember';
import { useLogout } from '@/features/auth/session';
import { NewServerDialog, openNewServer, useNewServerOpener } from '@/features/home/NewServerDialog';
import { accountMenuItems, editMenuItems, profilesMenuItems } from './accountMenu';
import { CommandPalette, usePaletteHotkey } from './CommandPalette';
import { DockSlot } from './dockSlot';
import { ini } from './initials';
import { useLiveServer } from './liveServer';
import { NotificationCenter } from './NotificationCenter';
import { useHideOnScroll } from './useHideOnScroll';

export interface NavLink {
  to: string;
  label: string;
  icon: IconName;
  external?: boolean;
  /** a small count after the label (NavBar `small`, e.g. players online) */
  count?: number;
}

/** Home's pages in the NavBar: Overview (cards), Servers (the table), Shared (with me), Activity. */
const HOME_LINKS: NavLink[] = [
  { to: '/', label: 'Overview', icon: 'gauge' },
  { to: '/servers', label: 'Servers', icon: 'box' },
  { to: '/shared', label: 'Shared', icon: 'users' },
  { to: '/activity', label: 'Activity', icon: 'clock' },
];

/**
 * A server's pages, in the design system's order (NavBar README: Overview, Files, Players, Content, Instances,
 * Schedules, Settings; More holds Properties, Worlds, Databases, Network, Activity). Every one is an H0rizon page
 * (docs/DESIGN_GAPS.md).
 */
function serverLinks(
  id: string,
  players?: number,
  instances?: number,
): { links: NavLink[]; more: NavLink[] } {
  return {
    links: [
      { to: `/servers/${id}`, label: 'Overview', icon: 'gauge' },
      { to: `/servers/${id}/files`, label: 'Files', icon: 'folder' },
      { to: `/servers/${id}/players`, label: 'Players', icon: 'users', count: players },
      { to: `/servers/${id}/content`, label: 'Content', icon: 'store' },
      { to: `/servers/${id}/instances`, label: 'Instances', icon: 'box', count: instances },
      { to: `/servers/${id}/schedules`, label: 'Schedules', icon: 'calendar' },
      { to: `/servers/${id}/settings`, label: 'Settings', icon: 'gear' },
    ],
    more: [
      { to: `/servers/${id}/worlds`, label: 'Worlds', icon: 'globe' },
      { to: `/servers/${id}/activity`, label: 'Activity', icon: 'clock' },
    ],
  };
}

/** whole numbers in the user's locale ("1,284") */
const num = new Intl.NumberFormat();

function ShellSkeleton() {
  return <div className="dk h0-dk" aria-busy="true" role="status" aria-label="Loading" />;
}

/** Guards: signed in, then email verification / required 2FA (Calagopus 403s other routes until done). */
export function RequireAccount({ children }: { children: ReactNode }) {
  const account = useAccount();
  const loc = useLocation();
  const logout = useLogout();
  const [ending] = useState(sessionShouldEnd);
  const ended = useRef(false);
  // "Remember me" was off and the browser was closed since: end the session (features/auth/remember.ts)
  useEffect(() => {
    if (ending && account.data && !ended.current) {
      ended.current = true;
      clearRemember();
      void logout();
    }
  }, [ending, account.data, logout]);
  if (ending && account.data) return <ShellSkeleton />;
  if (account.isPending) return <ShellSkeleton />;
  if (account.error) {
    if (account.error instanceof ApiError && (account.error.status === 401 || account.error.status === 403)) {
      // Never wrap the sign-in page itself: while this redirect is in flight the location is already /login, and
      // nesting it again would grow `next` without end (it did, in a test: out of memory).
      if (loc.pathname === '/login') return null;
      return <Navigate to="/login" search={{ next: `${loc.pathname}${loc.searchStr ?? ''}` }} replace />;
    }
    return (
      <main id="main" className="h0-page" tabIndex={-1}>
        <EmptyState
          icon="x"
          title="The panel isn’t responding"
          actions={
            <Button variant="primary" onClick={() => account.refetch()}>
              Try again
            </Button>
          }
        >
          Calagopus didn’t answer. Try again in a moment.
        </EmptyState>
      </main>
    );
  }
  const u = account.data;
  if (u.require_email_verification && !u.email_verified) return <VerifyEmailGate email={u.email} />;
  if (u.require_two_factor && !u.two_factor_satisfied) return <TwoFactorGate />;
  return <>{children}</>;
}

function TitleStrip({
  onSearch,
  onHelp,
  current,
  servers = [],
  crumb,
}: {
  /** Variant 9: the breadcrumb in place of the menubar (consumer shell) */
  crumb?: ReactNode;
  onSearch: () => void;
  onHelp: () => void;
  /** the server whose pages are open: Edit acts on it */
  current?: ApiServer;
  servers?: ApiServer[];
}) {
  const router = useRouter();
  const me = useAccount();
  const logout = useLogout();
  const { choice, setChoice } = useTheme();
  const themeItems: MenuEntry[] = (
    [
      ['dark', 'Dark'],
      ['light', 'Light'],
      ['charcoal', 'Charcoal'],
      ['system', 'Match system'],
    ] as const
  ).map(([v, label]) => ({
    kind: 'radio',
    label,
    checked: choice === v,
    onSelect: () => setChoice(v),
  }));
  const mt = (label: string) => (
    <button className="mt" type="button">
      {label}
    </button>
  );
  return (
    <header className="dk-top">
      <Link className="dk-logo" to="/" aria-label="Home">
        <BrandMark size={26} />
      </Link>
      <span className="nav2">
        <IconButton icon="arrl" label="Back" onClick={() => router.history.back()} />
        <IconButton icon="arrr" label="Forward" onClick={() => router.history.forward()} />
      </span>
      {crumb ?? (
        <nav className="dk-mb" aria-label="Menu">
          <Menu
            align="start"
            trigger={mt('File')}
            items={[
              {
                label: 'New server…',
                icon: 'plus',
                // admins get the admin stepper; everyone else the self-serve New server (same software step)
                onSelect: () =>
                  me.data?.admin
                    ? void router.navigate({ to: '/manage/servers', search: { create: '1' } as never })
                    : openNewServer(),
              },
              { kind: 'separator' },
              {
                label: 'Account settings',
                icon: 'gear',
                onSelect: () => void router.navigate({ to: '/me' }),
              },
            ]}
          />
          <Menu
            align="start"
            trigger={mt('Edit')}
            items={editMenuItems({
              current,
              go: (to, search) => void router.navigate({ to: to as never, search: search as never }),
            })}
          />
          <Menu
            align="start"
            trigger={mt('View')}
            items={[{ kind: 'label', label: 'Theme' }, ...themeItems]}
          />
          <Menu
            align="start"
            trigger={mt('Profiles')}
            items={profilesMenuItems({
              name: me.data?.username ?? '',
              email: me.data?.email,
              shared: servers.filter((x) => !x.is_owner).length,
              go: (to) => void router.navigate({ to: to as never }),
              logout: () => void logout(),
            })}
          />
          <Menu
            align="start"
            trigger={mt('Help')}
            items={[{ label: 'Keyboard shortcuts', icon: 'help', shortcut: ['?'], onSelect: onHelp }]}
          />
        </nav>
      )}
      <button className="dk-cc" type="button" onClick={onSearch}>
        <Icon name="search" size={14} />
        <span>Search all: servers, players, files, commands…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="dk-end">
        <NotificationCenter />
        <IconButton icon="help" label="Help" onClick={onHelp} />
      </div>
    </header>
  );
}

function NavBar({
  links,
  more,
  place,
  ctx,
  end,
}: {
  links: NavLink[];
  more?: NavLink[];
  place: string;
  /** the switcher before the tabs (server pages); Home has none, the rail already says where you are */
  ctx?: ReactNode;
  /** actions after the tabs */
  end?: ReactNode;
}) {
  const loc = useLocation();
  const router = useRouter();
  const slide = useSlider<HTMLElement>(`${place}|${loc.pathname}`, 'nav');
  useHoverGlide(slide, 'a');
  return (
    <header className="tnav dk-bar">
      {ctx ? (
        <>
          {ctx}
          <span className="vr" aria-hidden="true" />
        </>
      ) : null}
      <nav ref={slide} className="tn" aria-label={place}>
        {links.map((l) =>
          l.external ? (
            <a key={l.label} href={l.to}>
              <Icon name={l.icon} size={16} />
              <span className="lb">{l.label}</span>
            </a>
          ) : (
            <Link
              key={l.label}
              to={l.to}
              activeOptions={{ exact: true }}
              aria-current={loc.pathname === l.to ? 'page' : undefined}
            >
              <Icon name={l.icon} size={16} />
              <span className="lb">{l.label}</span>
              {l.count ? <small>{l.count}</small> : null}
            </Link>
          ),
        )}
      </nav>
      {more?.length ? (
        <span className="tnm">
          <Menu
            align="end"
            trigger={(() => {
              // the More button shows the page it holds when you are on it (NavBar `.more.cur`)
              const cur = more.find((l) => !l.external && loc.pathname === l.to);
              return (
                <button
                  type="button"
                  className={cur ? 'more cur' : 'more'}
                  aria-haspopup="menu"
                  aria-label={cur ? `More pages, ${cur.label} open` : 'More pages'}
                >
                  {cur ? <Icon name={cur.icon} size={16} /> : null}
                  <span className="lb">{cur ? cur.label : 'More'}</span>
                  <Icon name="chev" size={14} />
                </button>
              );
            })()}
            items={more.map((l) => ({
              label: l.label,
              icon: l.icon,
              onSelect: () => {
                if (l.external) window.location.href = l.to;
                else void router.navigate({ to: l.to });
              },
            }))}
          />
        </span>
      ) : null}
      {end ? <span className="h0-dact">{end}</span> : null}
    </header>
  );
}

/** the switcher's second line: software and where it runs */
function stateLine(s: ApiServer) {
  if (s.is_suspended) return 'Suspended';
  if (s.status === 'installing') return 'Installing';
  if (s.status === 'install_failed') return 'Install failed';
  return s.egg?.name ?? s.node_name;
}

function dotFor(s: ApiServer) {
  if (s.is_suspended || s.status === 'install_failed') return 'error';
  if (s.status === 'installing' || s.is_transferring) return 'starting';
  return '';
}

/** Variant 9 rail (owner 2026-11-28): Home, Marketplace, Activity; your servers, New server with the self-serve
 *  quota under it; servers shared with you. One sliding marker shows where you are; hover glides between items. */
const RAIL_MAX = 12;

/**
 * How many server slots (a tile or a "+N") fit in the rail's column without it scrolling: the column's height minus
 * everything that is not a slot, divided by one slot's height plus the gap. Re-measured when the window resizes.
 */
function useRailRoom(rail: RefObject<HTMLElement | null>, count: number): number {
  const [room, setRoom] = useState(RAIL_MAX * 2);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the number of servers changes
  useLayoutEffect(() => {
    const el = rail.current;
    const side = el?.parentElement;
    if (!el || !side) return;
    const measure = () => {
      const slots = [...el.querySelectorAll<HTMLElement>(':scope > .tw')].filter((w) =>
        w.querySelector(':scope > .st, :scope > .h0-rmore'),
      );
      const gap = Number.parseFloat(getComputedStyle(el).rowGap) || 0;
      const step = (slots[0]?.offsetHeight ?? 40) + gap;
      const cs = getComputedStyle(side);
      const avail =
        side.clientHeight - Number.parseFloat(cs.paddingTop) - Number.parseFloat(cs.paddingBottom);
      const fixed = el.scrollHeight - slots.length * step;
      setRoom(Math.max(0, Math.floor((avail - fixed + gap) / step)));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(side);
    return () => ro?.disconnect();
  }, [rail, count]);
  return room;
}

function Rail({ servers, admin }: { servers: ApiServer[]; admin: boolean }) {
  const quota = useSelfServeQuota(!admin);
  const q = quota.data?.enabled ? quota.data : null;
  const selfServe = !!q && q.used < q.max_servers;
  const loc = useLocation();
  const p = loc.pathname;
  const mine = servers.filter((s) => s.is_owner);
  const shared = servers.filter((s) => !s.is_owner);
  const sid = /^\/servers\/([^/]+)/.exec(p)?.[1];
  const homeOn = /^\/(servers|shared)?$/.test(p);
  const activeKey = homeOn
    ? 'home'
    : p.startsWith('/market')
      ? 'market'
      : p === '/activity'
        ? 'activity'
        : sid
          ? `s:${sid}`
          : '';
  const slide = useSlider<HTMLElement>(activeKey);
  useHoverGlide(slide, '.b, .st', 0);
  const room = useRailRoom(slide, mine.length + shared.length);
  const b = (key: string, label: string, node: (c: string) => ReactNode) => (
    <span key={key} className={`tw hov${activeKey === key ? ' on' : ''}`}>
      {node('b')}
      <span className="tt" data-side="right" role="tooltip">
        {label}
      </span>
    </span>
  );
  // The rail never scrolls (a scrolling rail clipped the tooltips): each group shows as many tiles as fit, at most
  // RAIL_MAX, always including the open server; the rest sit behind "+N". Your servers get the room first.
  const ownSlots = Math.min(RAIL_MAX, mine.length, Math.max(0, room - (shared.length ? 1 : 0)));
  const sharedSlots = Math.min(RAIL_MAX, shared.length, Math.max(0, room - ownSlots));
  const fit = (list: ApiServer[], slots: number) => {
    if (list.length <= slots) return { show: list, extra: 0 };
    const keep = Math.max(0, slots - 1);
    const head = list.slice(0, keep);
    const open = list.find((s) => sid === s.uuid_short || sid === s.uuid);
    const show = open && keep && !head.includes(open) ? [...head.slice(0, keep - 1), open] : head;
    return { show, extra: list.length - show.length };
  };
  const own = fit(mine, ownSlots);
  const shr = fit(shared, sharedSlots);
  const more = (extra: number, total: number, to: '/servers' | '/shared', what: string) =>
    extra > 0
      ? b(`more:${to}`, `All ${total} ${what}`, (c) => (
          <Link
            className={`${c} h0-rmore`}
            to={to}
            aria-label={`+${num.format(extra)} more, all ${total} ${what}`}
          >
            +{num.format(extra)}
          </Link>
        ))
      : null;
  const tile = (s: ApiServer) => {
    const on = sid === s.uuid_short || sid === s.uuid;
    return (
      <span key={s.uuid} className={`tw hov${on ? ' on' : ''}`}>
        <Link
          className="st"
          to="/servers/$id"
          params={{ id: s.uuid_short }}
          aria-current={on ? 'page' : undefined}
          style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}
        >
          <span aria-hidden="true">{ini(s.name)}</span>
          <span className="h0-sr">
            {s.name}
            {s.is_owner ? '' : ' (shared with you)'}
          </span>
          {dotFor(s) ? <span className={`dot ${dotFor(s)}`} /> : null}
          {s.is_owner ? null : (
            <span className="h0-shr" aria-hidden="true">
              <Icon name="users" size={12} />
            </span>
          )}
        </Link>
        <span className="tt" data-side="right" role="tooltip">
          {s.name}
          {s.is_owner ? '' : ' · shared'}
        </span>
      </span>
    );
  };
  return (
    <nav ref={slide} className="railv dk-rail h0-rail9" aria-label="Main">
      {b('home', 'Home', (c) => (
        <Link className={c} to="/" aria-label="Home" aria-current={homeOn ? 'page' : undefined}>
          <Icon name="home" size={20} />
        </Link>
      ))}
      {b('market', 'Marketplace', (c) => (
        <Link
          className={c}
          to="/market"
          aria-label="Marketplace"
          aria-current={p.startsWith('/market') ? 'page' : undefined}
        >
          <Icon name="store" size={20} />
        </Link>
      ))}
      {b('activity', 'Activity', (c) => (
        <Link
          className={c}
          to="/activity"
          aria-label="Activity"
          aria-current={p === '/activity' ? 'page' : undefined}
        >
          <Icon name="clock" size={20} />
        </Link>
      ))}
      {mine.length || admin || selfServe ? <hr /> : null}
      {own.show.map(tile)}
      {ownSlots ? more(own.extra, mine.length, '/servers', 'servers') : null}
      {admin
        ? b('new', 'Create server', (c) => (
            <Link className={c} to="/manage/servers" search={{ create: '1' }} aria-label="Create server">
              <Icon name="plus" size={20} />
            </Link>
          ))
        : selfServe
          ? b('new', `New server · ${q.max_servers - q.used} left`, (c) => (
              <button type="button" className={c} aria-label="New server" onClick={openNewServer}>
                <Icon name="plus" size={20} />
              </button>
            ))
          : null}
      {q && !admin ? (
        <span
          className="h0-rq"
          role="img"
          aria-label={`${q.used} of ${q.max_servers} self-serve servers used`}
          title={`${q.used} of ${q.max_servers} self-serve servers`}
        >
          <span className="bars" aria-hidden="true">
            {Array.from({ length: Math.min(q.max_servers, 8) }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed slots
              <i key={i} className={i < q.used ? 'on' : undefined} />
            ))}
          </span>
          {q.used}/{q.max_servers}
        </span>
      ) : null}
      {sharedSlots ? <hr /> : null}
      {shr.show.map(tile)}
      {sharedSlots ? more(shr.extra, shared.length, '/shared', 'shared servers') : null}
    </nav>
  );
}

function AccountButton({
  name,
  admin,
  placement,
}: {
  name: string;
  admin: boolean;
  placement: 'bar' | 'phone';
}) {
  const logout = useLogout();
  const { choice, setChoice } = useTheme();
  const router = useRouter();
  const me = useAccount().data;
  return (
    <Menu
      side="top"
      align={placement === 'bar' ? 'start' : 'end'}
      items={accountMenuItems({
        name,
        email: me?.email,
        role: admin ? 'Admin' : (me?.role?.name ?? null),
        admin: admin || hasAdmin(),
        choice,
        setChoice,
        go: (to) => void router.navigate({ to: to as never }),
        profileTo: me?.uuid ? `/market/creators/h0rizon/${me.uuid}` : undefined,
        logout: () => void logout(),
      })}
      trigger={
        placement === 'bar' ? (
          <button className="h0-me" type="button">
            <span aria-hidden="true">{ini(name)}</span>
            <span className="h0-sr">Account: {name}</span>
          </button>
        ) : (
          <button type="button">
            <span className="pi2">
              <Icon name="dots" size={20} />
            </span>
            More
          </button>
        )
      }
    />
  );
}

/** Variant 9 title strip: H0rizon › where you are, and the server's address with a copy button. */
function Crumb({ place, addr }: { place: string; addr?: string | null }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <nav className="h0-crumb" aria-label="Breadcrumb">
      <Link to="/">H0rizon</Link>
      <Icon name="chevr" size={14} />
      <b>
        <bdi>{place}</bdi>
      </b>
      {addr ? (
        <button
          type="button"
          className="h0-addr"
          title="Copy address"
          aria-label={copied ? 'Address copied' : `Copy address ${addr}`}
          onClick={() =>
            platform()
              .copy(addr)
              .then(() => setCopied(true))
              .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }))
          }
        >
          <span className="mono">{addr}</span>
          <span className={`h0-swap${copied ? ' on' : ''}`} aria-hidden="true">
            <Icon name="copy" size={13} />
            <Icon name="check" size={13} />
          </span>
        </button>
      ) : null}
    </nav>
  );
}

/** The server switcher at the start of the tab bar: tile, name, state; opens a menu of your servers. */
function Switcher({ current, servers, state }: { current: ApiServer; servers: ApiServer[]; state: string }) {
  const router = useRouter();
  return (
    <Menu
      align="start"
      trigger={
        <button type="button" className="ctx h0-sw">
          <span
            className="tile"
            aria-hidden="true"
            style={{ background: `hsl(${hue(current.name)} 50% 50% / .22)` }}
          >
            {ini(current.name)}
            {dotFor(current) ? <span className={`dot ${dotFor(current)}`} /> : null}
          </span>
          <span className="tx">
            <b>
              <bdi>{current.name}</bdi>
            </b>
            <small>
              {state}
              {current.is_owner ? '' : ' · shared'}
            </small>
          </span>
          <span className="h0-sr">, switch server</span>
          <Icon name="chev" size={14} />
        </button>
      }
      items={[
        { kind: 'label', label: 'Switch server' },
        ...servers.slice(0, 30).map((s) => ({
          kind: 'check' as const,
          label: s.name,
          checked: s.uuid === current.uuid,
          onCheckedChange: () =>
            void router.navigate({
              to: loc0(router.state.location.pathname, current.uuid_short, s.uuid_short) as never,
            }),
        })),
        { kind: 'separator' },
        { label: 'All servers', icon: 'box', onSelect: () => void router.navigate({ to: '/servers' }) },
      ]}
    />
  );
}

/** the same page on another server (Files stays Files), else its Overview */
function loc0(path: string, from: string, to: string) {
  const rest = path.slice(`/servers/${from}`.length);
  return `/servers/${to}${/^\/[a-z]+$/.test(rest) ? rest : ''}`;
}

const STATE_LABEL: Record<string, string> = {
  running: 'Running',
  starting: 'Starting',
  stopping: 'Stopping',
  offline: 'Offline',
};

function useLiveState() {
  const live = useLiveServer();
  const store = live?.store;
  const pick = useSyncExternalStore(
    (f) => store?.subscribe(f) ?? (() => {}),
    () => store?.getState() ?? null,
    () => null,
  );
  return { id: live?.id, power: pick?.power ?? pick?.stats?.state ?? null, stats: pick?.stats ?? null };
}

function serverState(s: ApiServer, power: string | null): { key: string; label: string } {
  if (s.is_suspended) return { key: 'error', label: 'Suspended' };
  if (s.status === 'install_failed') return { key: 'error', label: 'Install failed' };
  if (s.status === 'installing') return { key: 'starting', label: 'Installing' };
  if (s.is_transferring) return { key: 'starting', label: 'Moving' };
  if (!power) return { key: 'idle', label: '—' };
  return {
    key: power === 'running' ? 'on' : power === 'offline' ? 'off' : 'starting',
    label: STATE_LABEL[power] ?? power,
  };
}

function Meter({
  label,
  value,
  of,
  warnAt = 0.85,
}: {
  label: string;
  value: string;
  of: number;
  warnAt?: number;
}) {
  const f = Math.max(0, Math.min(1, of));
  const warn = f >= warnAt;
  return (
    <span className={`si${warn ? ' w' : ''}`}>
      {label} <b>{value}</b>
      <span className="mm" aria-hidden="true">
        <i style={{ transform: `scaleX(${f})` }} />
      </span>
    </span>
  );
}

/**
 * Variant 9 status bar (owner 2026-11-28, from Variant 3): the profile picture sits in a notch at the start, then
 * what matters on this page. A server page: state, uptime, players, CPU and memory (live, from the page's own
 * socket), and its node. Elsewhere: your servers at a glance, with anything that needs you.
 */
function StatusBar({
  name,
  admin,
  current,
  servers,
}: {
  name: string;
  admin: boolean;
  current?: ApiServer;
  servers: ApiServer[];
}) {
  const live = useLiveState();
  const sid = current?.uuid_short ?? '';
  const mc = useQuery(mcStatusQuery(sid, false));
  const own = servers.filter((s) => s.is_owner);
  const shared = servers.length - own.length;
  const installing = servers.filter((s) => s.status === 'installing');
  const broken = servers.filter((s) => s.is_suspended || s.status === 'install_failed');
  let items: ReactNode;
  let end: ReactNode = null;
  if (current) {
    const isLive = live.id === current.uuid_short || live.id === current.uuid;
    const st = serverState(current, isLive ? live.power : null);
    const stats = isLive && live.power && live.power !== 'offline' ? live.stats : null;
    const cpuMax = current.limits.cpu || 100;
    items = (
      <>
        <span className="si">
          <span className={`dot ${st.key}`} />
          <b>{st.label}</b>
          {stats?.uptime ? <span className="mut">up {uptime(stats.uptime)}</span> : null}
        </span>
        {mc.data?.reachable && mc.data.players_online != null ? (
          <Link className="si" to="/servers/$id/players" params={{ id: sid }}>
            <Icon name="users" size={13} />
            <b>{num.format(mc.data.players_online)}</b>
            {mc.data.players_max ? `/ ${num.format(mc.data.players_max)}` : ''}
          </Link>
        ) : null}
        {stats ? (
          <>
            <Meter
              label="CPU"
              value={`${Math.round(stats.cpu_absolute)} %`}
              of={stats.cpu_absolute / cpuMax}
            />
            <Meter
              label="Memory"
              value={bytes(stats.memory_bytes)}
              of={stats.memory_limit_bytes ? stats.memory_bytes / stats.memory_limit_bytes : 0}
            />
          </>
        ) : null}
      </>
    );
    end = (
      <span className="si mut end" title={`Node ${current.node_name} · ${current.location_name}`}>
        <Icon name="globe" size={13} />
        <bdi>{current.node_name}</bdi>
      </span>
    );
  } else {
    items = (
      <>
        <Link className="si" to="/servers">
          <Icon name="box" size={13} />
          <b>{own.length}</b> {own.length === 1 ? 'server' : 'servers'}
        </Link>
        {shared ? (
          <Link className="si" to="/shared">
            <Icon name="users" size={13} />
            <b>{shared}</b> shared
          </Link>
        ) : null}
        {installing.slice(0, 2).map((s) => (
          <Link key={s.uuid} className="si" to="/servers/$id" params={{ id: s.uuid_short }}>
            <span className="dot starting" />
            <bdi>{s.name}</bdi> installing
          </Link>
        ))}
        {broken.slice(0, 2).map((s) => (
          <Link key={s.uuid} className="si w" to="/servers/$id" params={{ id: s.uuid_short }}>
            <Icon name="bolt" size={13} />
            <bdi>{s.name}</bdi> {s.is_suspended ? 'suspended' : 'install failed'}
          </Link>
        ))}
      </>
    );
  }
  return (
    <footer className="h0-sbar">
      <span className="bump" aria-hidden="true" />
      <AccountButton name={name} admin={admin} placement="bar" />
      {/* re-keyed per place so the items cross-fade in when you move between Home and a server */}
      <span key={current ? current.uuid : 'home'} className="items">
        {/* the left items yield and fade at the edge; the node on the right always stays whole */}
        <span className="lft">{items}</span>
        {end}
      </span>
    </footer>
  );
}

function PhoneNav({ name, admin }: { name: string; admin: boolean }) {
  const loc = useLocation();
  return (
    <nav className="phn-nav h0-phnav" aria-label="Main">
      <Link to="/" aria-current={/^\/(servers|shared)?$/.test(loc.pathname) ? 'page' : undefined}>
        <span className="pi2">
          <Icon name="home" size={20} />
        </span>
        Home
      </Link>
      <Link to="/activity" aria-current={loc.pathname === '/activity' ? 'page' : undefined}>
        <span className="pi2">
          <Icon name="clock" size={20} />
        </span>
        Activity
      </Link>
      <AccountButton name={name} admin={admin} placement="phone" />
    </nav>
  );
}

/** Live region that announces the page title after in-app navigation (not on first load). */
function RouteAnnouncer() {
  const loc = useLocation();
  const [text, setText] = useState('');
  const [first, setFirst] = useState(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: announce on path change only
  useEffect(() => {
    if (first) return setFirst(false);
    const t = setTimeout(() => setText(document.title), 100);
    return () => clearTimeout(t);
  }, [loc.pathname]);
  return (
    <div className="h0-sr" aria-live="polite">
      {text}
    </div>
  );
}

export function AppShell() {
  const loc = useLocation();
  const account = useAccount();
  const servers = useServers();
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [newServer, setNewServer] = useState(false);
  useNewServerOpener(() => setNewServer(true));
  const shell = useRef<HTMLDivElement>(null);
  useHideOnScroll(shell);
  usePaletteHotkey(
    () => setPalette(true),
    () => setHelp(true),
  );
  const sid = /^\/servers\/([^/]+)/.exec(loc.pathname)?.[1];
  // players online for the NavBar count: read from the cache the server pages fill (never fetched here)
  const mc = useQuery(mcStatusQuery(sid ?? '', false));
  // the Instances page's list, from the cache only (counted once it has been opened)
  const inst = useQuery<{ items: unknown[] } | null>({
    queryKey: ['server', sid ?? '', 'instances'],
    queryFn: () => null,
    enabled: false,
  });
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const u = account.data;
  if (!u) return null;
  const name = u.username;
  const list = servers.data ?? [];
  if (loc.pathname === '/manage' || loc.pathname.startsWith('/manage/'))
    return (
      <AdminContent
        onSearch={() => setPalette(true)}
        onHelp={() => setHelp(true)}
        bell={<AlertsBell />}
        extras={
          <>
            <RouteAnnouncer />
            <AdminPalette open={palette} onOpenChange={setPalette} servers={list} />
            <ShortcutsHelp open={help} onOpenChange={setHelp} />
          </>
        }
      />
    );
  const current = sid ? list.find((x) => x.uuid_short === sid || x.uuid === sid) : undefined;
  const market = /^\/market(\/|$)/.test(loc.pathname);
  const a = current?.allocation;
  const place = current
    ? current.name
    : market
      ? 'Marketplace'
      : (HOME_LINKS.find((l) => l.to === loc.pathname)?.label ?? 'Home');
  return (
    <div className="dk h0-dk h0-v9" ref={shell}>
      <TitleStrip
        onSearch={() => setPalette(true)}
        onHelp={() => setHelp(true)}
        current={current}
        servers={list}
        crumb={<Crumb place={place} addr={a ? `${a.ip_alias || a.ip}:${a.port}` : null} />}
      />
      {market ? (
        // the marketplace's own bar is portalled in here (MarketShell › InDock)
        <header className="tnav dk-bar h0-mkdock" ref={setDock} />
      ) : current ? (
        <NavBar
          {...serverLinks(
            current.uuid_short,
            mc.data?.reachable ? (mc.data.players_online ?? undefined) : undefined,
            inst.data?.items.length || undefined,
          )}
          place={current.name}
          ctx={<Switcher current={current} servers={list} state={stateLine(current)} />}
        />
      ) : (
        <NavBar links={HOME_LINKS} place="Home" />
      )}
      <div className="dk-side">
        <Rail servers={list} admin={u.admin} />
      </div>
      {/* re-keyed per page so each page fades up as it arrives (motion rule); pages stay direct children (.dk-c > .ov) */}
      <DockSlot.Provider value={market ? dock : undefined}>
        <main
          key={market ? '/market' : loc.pathname}
          id="main"
          className="dk-c h0-in-up"
          tabIndex={-1}
          data-scroll-restoration-id="main"
        >
          <Outlet />
        </main>
      </DockSlot.Provider>
      <StatusBar name={name} admin={u.admin} current={current} servers={list} />
      <PhoneNav name={name} admin={u.admin} />
      <RouteAnnouncer />
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        servers={list}
        current={list.find((s) => s.uuid_short === sid || s.uuid === sid)}
      />
      <ShortcutsHelp open={help} onOpenChange={setHelp} />
      {u.admin ? null : <NewServerDialog open={newServer} onOpenChange={setNewServer} />}
    </div>
  );
}

function ShortcutsHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const rows: [string[], string][] = [
    [['Ctrl', 'K'], 'Search all'],
    [['?'], 'Show keyboard shortcuts'],
    [['Esc'], 'Close a dialog or menu'],
  ];
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      icon="help"
      title="Keyboard shortcuts"
      footer={
        <Button variant="primary" size="lg" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      }
    >
      <dl className="sum" style={{ margin: 0 }}>
        {rows.map(([k, label]) => (
          <div key={label}>
            <dt>
              <span className="kbdg">
                {k.map((x) => (
                  <kbd key={x}>{x}</kbd>
                ))}
              </span>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </RichDialog>
  );
}

/** Route component for everything behind sign-in. */
/** Signed in, without the shell (the pop-out console window). */
export function SignedInBare() {
  return (
    <RequireAccount>
      <Outlet />
    </RequireAccount>
  );
}

export function SignedInShell() {
  return (
    <RequireAccount>
      <AppShell />
    </RequireAccount>
  );
}

/** Ctrl K in the admin area: the admin groups (AdminSearch). Mounted only there, so the lists load only there. */
function AdminPalette(p: { open: boolean; onOpenChange: (o: boolean) => void; servers: ApiServer[] }) {
  const extra = useAdminPalette(p.open);
  return <CommandPalette {...p} extra={extra} />;
}

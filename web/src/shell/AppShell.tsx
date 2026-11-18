// The signed-in frame (design system AppShell): title strip (Menubar) → NavBar (bar + rail fused in one `dock` shape)
// → page. No contextual sidebar. Phones (<860px): strip with mark, search and bell; NavBar as a scrolling strip; a
// bottom nav instead of the rail. Signed-out visitors go to /login?next=…; account gates (email, 2FA) come first.

import { ApiError } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { hue } from '@h0/core/hue';
import { hasAdmin } from '@h0/core/permissions';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Menu,
  type MenuEntry,
  RichDialog,
  useHoverGlide,
  useSlider,
  useTheme,
} from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useLocation, useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BrandMark } from '@/api/branding';
import { mcStatusQuery, useSelfServeQuota } from '@/api/h0rizon';
import { useAccount, useServers } from '@/api/queries';
import { CLASSIC } from '@/app/handoff';
import { AdminContent } from '@/features/admin/AdminShell';
import { AlertsBell } from '@/features/admin/AlertsBell';
import { useAdminPalette } from '@/features/admin/palette';
import { TwoFactorGate, VerifyEmailGate } from '@/features/auth/AccountGates';
import { clearRemember, sessionShouldEnd } from '@/features/auth/remember';
import { useLogout } from '@/features/auth/session';
import { NewServerDialog, openNewServer, useNewServerOpener } from '@/features/home/NewServerDialog';
import { useT } from '@/i18n';
import { accountMenuItems, editMenuItems, profilesMenuItems } from './accountMenu';
import { CommandPalette, usePaletteHotkey } from './CommandPalette';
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
 * Schedules, Settings; More holds Properties, Worlds, Databases, Network, Activity). Built pages open here; the rest
 * open their classic page until their milestone. Players, Content, Instances, Properties and Worlds have no classic
 * page and arrive in M4 (docs/DESIGN_GAPS.md). Backups and Startup sit in More until Files (M3) and Settings (M5)
 * hold them as tabs, as the design does.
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

function initials(name: string) {
  return (
    name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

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
            <>
              <Button variant="primary" onClick={() => account.refetch()}>
                Try again
              </Button>
              <a className="pbtn ol" href={CLASSIC}>
                Open classic panel
              </a>
            </>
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
  bell,
  current,
  servers = [],
}: {
  onSearch: () => void;
  onHelp: () => void;
  /** the admin area's alerts popover in place of the notifications menu */
  bell?: ReactNode;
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
        <Menu align="start" trigger={mt('View')} items={[{ kind: 'label', label: 'Theme' }, ...themeItems]} />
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
          items={[
            { label: 'Keyboard shortcuts', icon: 'help', shortcut: ['?'], onSelect: onHelp },
            { label: 'Classic panel', icon: 'out', onSelect: () => location.assign(CLASSIC) },
          ]}
        />
      </nav>
      <button className="dk-cc" type="button" onClick={onSearch}>
        <Icon name="search" size={14} />
        <span>
          {bell
            ? 'Search everything: servers, users, nodes, settings…'
            : 'Search all: servers, players, files, commands…'}
        </span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="dk-end">
        {bell ?? <NotificationCenter />}
        <IconButton icon="help" label="Help" onClick={onHelp} />
      </div>
    </header>
  );
}

function NavBar({
  links,
  more,
  place,
  tile,
}: {
  links: NavLink[];
  more?: NavLink[];
  place: string;
  tile: ReactNode;
}) {
  const loc = useLocation();
  const router = useRouter();
  const slide = useSlider<HTMLElement>(`${place}|${loc.pathname}`, 'nav');
  useHoverGlide(slide, 'a');
  return (
    <header className="tnav dk-bar">
      <span className="ctx">
        {tile}
        <bdi>{place}</bdi>
      </span>
      <span className="vr" aria-hidden="true" />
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
    </header>
  );
}

function dotFor(s: ApiServer) {
  if (s.is_suspended || s.status === 'install_failed') return 'error';
  if (s.status === 'installing' || s.is_transferring) return 'starting';
  return '';
}

function Rail({ servers, admin }: { servers: ApiServer[]; admin: boolean }) {
  const quota = useSelfServeQuota(!admin);
  const selfServe = !!quota.data?.enabled && quota.data.used < quota.data.max_servers;
  const loc = useLocation();
  const glide = useRef<HTMLElement>(null);
  useHoverGlide(glide, '.b, .st', 0);
  const b = (label: string, node: (c: string) => ReactNode) => (
    <span key={label} className="tw hov">
      {node('b')}
      <span className="tt" data-side="right" role="tooltip">
        {label}
      </span>
    </span>
  );
  return (
    <nav ref={glide} className="railv dk-rail" aria-label="Main">
      {b('Home', (c) => (
        <Link
          className={c}
          to="/"
          aria-label="Home"
          aria-current={/^\/(servers|shared)?$/.test(loc.pathname) ? 'page' : undefined}
        >
          <Icon name="home" size={20} />
        </Link>
      ))}
      {b('Marketplace', (c) => (
        <Link
          className={c}
          to="/market"
          aria-label="Marketplace"
          aria-current={loc.pathname.startsWith('/market') ? 'page' : undefined}
        >
          <Icon name="store" size={20} />
        </Link>
      ))}
      {b('Activity', (c) => (
        <Link
          className={c}
          to="/activity"
          aria-label="Activity"
          aria-current={loc.pathname === '/activity' ? 'page' : undefined}
        >
          <Icon name="clock" size={20} />
        </Link>
      ))}
      {admin
        ? b('Admin', (c) => (
            <Link className={c} to="/manage" aria-label="Admin">
              <Icon name="shield" size={20} />
            </Link>
          ))
        : null}
      <hr />
      {servers.slice(0, 12).map((s) => (
        <span key={s.uuid} className="tw hov">
          <Link
            className={`st${loc.pathname.startsWith(`/servers/${s.uuid_short}`) ? ' on' : ''}`}
            to="/servers/$id"
            params={{ id: s.uuid_short }}
            style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}
          >
            <span aria-hidden="true">{initials(s.name)}</span>
            <span className="h0-sr">{s.name}</span>
            {dotFor(s) ? <span className={`dot ${dotFor(s)}`} /> : null}
          </Link>
          <span className="tt" data-side="right" role="tooltip">
            {s.name}
          </span>
        </span>
      ))}
      {admin
        ? b('Create server', (c) => (
            <Link className={c} to="/manage/servers" search={{ create: '1' }} aria-label="Create server">
              <Icon name="plus" size={20} />
            </Link>
          ))
        : selfServe
          ? b('New server', (c) => (
              <button type="button" className={c} aria-label="New server" onClick={openNewServer}>
                <Icon name="plus" size={20} />
              </button>
            ))
          : null}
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
  placement: 'rail' | 'phone';
}) {
  const logout = useLogout();
  const { choice, setChoice } = useTheme();
  const t = useT();
  const router = useRouter();
  const me = useAccount().data;
  return (
    <Menu
      side={placement === 'rail' ? 'right' : 'top'}
      align="end"
      items={accountMenuItems({
        name,
        email: me?.email,
        role: admin ? 'Admin' : (me?.role?.name ?? null),
        admin: admin || hasAdmin(),
        choice,
        setChoice,
        go: (to) => void router.navigate({ to: to as never }),
        profileTo: me?.uuid ? `/market/creators/h0rizon/${me.uuid}` : undefined,
        classicLabel: t('handoff.open'),
        classicHref: CLASSIC,
        logout: () => void logout(),
      })}
      trigger={
        placement === 'rail' ? (
          <button className="dk-me" type="button">
            <span aria-hidden="true">{initials(name)}</span>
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
  const u = account.data;
  if (!u) return null;
  const name = u.username;
  const list = servers.data ?? [];
  if (loc.pathname === '/manage' || loc.pathname.startsWith('/manage/'))
    return (
      <AdminContent
        toolbar={
          <TitleStrip onSearch={() => setPalette(true)} onHelp={() => setHelp(true)} bell={<AlertsBell />} />
        }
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
  return (
    <div className="dk h0-dk" ref={shell}>
      <TitleStrip
        onSearch={() => setPalette(true)}
        onHelp={() => setHelp(true)}
        current={current}
        servers={list}
      />
      {current ? (
        <NavBar
          {...serverLinks(
            current.uuid_short,
            mc.data?.reachable ? (mc.data.players_online ?? undefined) : undefined,
            inst.data?.items.length || undefined,
          )}
          place={current.name}
          tile={
            <span className="tile" style={{ background: `hsl(${hue(current.name)} 50% 50% / .22)` }}>
              {initials(current.name)}
              {dotFor(current) ? <span className={`dot ${dotFor(current)}`} /> : null}
            </span>
          }
        />
      ) : (
        <NavBar
          links={HOME_LINKS}
          place="Home"
          tile={
            <span className="tile">
              <Icon name="home" size={16} />
            </span>
          }
        />
      )}
      <div className="dk-side">
        <Rail servers={list} admin={u.admin} />
        <AccountButton name={name} admin={u.admin} placement="rail" />
      </div>
      {/* re-keyed per page so each page fades up as it arrives (motion rule); pages stay direct children (.dk-c > .ov) */}
      <main
        key={/^\/market(\/|$)/.test(loc.pathname) ? '/market' : loc.pathname}
        id="main"
        className="dk-c h0-in-up"
        tabIndex={-1}
        data-scroll-restoration-id="main"
      >
        <Outlet />
      </main>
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

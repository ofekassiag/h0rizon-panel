import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { TwoFactorGate, VerifyEmailGate } from '@/features/auth/AccountGates';
import { ApiError } from '@/lib/api/client';
import { useAccount, useServer, useServers } from '@/lib/api/queries';
import { useUi } from '@/stores/ui';
import { GlobalAnnouncements } from './Announcements';
import { SERVER_SECTIONS } from './nav';
import { OfflineBanner } from './OfflineBanner';
import { Palette } from './Palette';
import { AccountMenu, Rail } from './Rail';
import { Sidebar } from './Sidebar';
import { chordTarget, ShortcutHelp } from './shortcuts';

function MenuBar() {
  const nav = useNavigate();
  const toggle = useUi((s) => s.toggleSidebarHidden);
  return (
    <header className="mbar">
      <button type="button" className="mi" aria-label="Back" title="Back (Alt+←)" onClick={() => nav(-1)}>
        <Icon name="arrl" />
      </button>
      <button
        type="button"
        className="mi"
        aria-label="Forward"
        title="Forward (Alt+→)"
        onClick={() => nav(1)}
      >
        <Icon name="arrr" />
      </button>
      <button
        type="button"
        className="mi"
        aria-label="Toggle sidebar"
        title="Toggle sidebar (Ctrl+B)"
        onClick={toggle}
      >
        <Icon name="panel" />
      </button>
      <span className="gap" />
      <span className="mute" style={{ fontSize: 13 }}>
        H0rizon Panel
      </span>
    </header>
  );
}

function useTitle(): [string, string | null] {
  const { id } = useParams();
  const loc = useLocation();
  const server = useServer(id ?? '');
  if (id) {
    const seg = loc.pathname.split('/')[3] ?? '';
    const sec = SERVER_SECTIONS.find((s) => s.id === seg);
    const extra: Record<string, string> = { history: 'Resource history', trash: 'Trash' };
    return [server.data?.name ?? 'Server', sec?.label ?? extra[seg] ?? 'Console'];
  }
  if (loc.pathname.startsWith('/activity')) return ['Activity', null];
  if (loc.pathname === '/me') return ['Account', null];
  if (loc.pathname.startsWith('/market')) return ['Marketplace', null];
  if (loc.pathname.startsWith('/manage/selfserve')) return ['Self-serve servers', null];
  if (loc.pathname.startsWith('/manage/market')) return ['Marketplace moderation', null];
  return ['Dashboard', null];
}

function TopBar({ onSearch }: { onSearch: () => void }) {
  const setOpen = useUi((s) => s.setSidebarOpen);
  const [title, sub] = useTitle();
  /** Screen readers: announce in-app page changes (the browser only announces the first load). */
  const [said, setSaid] = useState('');
  const { pathname } = useLocation();
  /** The path of the first load: no announcement until the user actually navigates away from it. */
  const startPath = useRef<string | null>(pathname);
  useEffect(() => {
    const label = sub ? `${title} · ${sub}` : title;
    document.title = `${label} — H0rizon`;
    if (startPath.current !== null && pathname === startPath.current) return;
    startPath.current = null;
    setSaid(label);
  }, [title, sub, pathname]);
  return (
    <div className="top">
      <span className="sr" role="status" aria-live="polite">
        {said}
      </span>
      <button type="button" className="b mob" aria-label="Open menu" onClick={() => setOpen(true)}>
        <Icon name="menu" size={18} />
      </button>
      <span className="desk mute">
        <Icon name="proj" size={18} />
      </span>
      {/* the page's h1 (axe page-has-heading-one); page cards keep their h2 titles */}
      <h1 className="name">
        {title}
        {sub ? <span className="mute"> / {sub}</span> : null}
      </h1>
      <button
        type="button"
        className="b"
        aria-label="Quick actions"
        title="Quick actions (Ctrl+K)"
        onClick={onSearch}
        style={{ marginLeft: 'auto' }}
      >
        <Icon name="search" size={18} />
      </button>
      <span className="mob">
        <AccountMenu placement="bottom-end" />
      </span>
    </div>
  );
}

function BottomNav() {
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '');
  const setOpen = useUi((s) => s.setSidebarOpen);
  return (
    <nav className="bnav" aria-label="Main">
      <NavLink to="/" end className={cls}>
        <span className="ic">
          <Icon name="home" size={20} />
        </span>
        Dashboard
      </NavLink>
      <button type="button" onClick={() => setOpen(true)}>
        <span className="ic">
          <Icon name="layers" size={20} />
        </span>
        Servers
      </button>
      <NavLink to="/market" className={cls}>
        <span className="ic">
          <Icon name="store" size={20} />
        </span>
        Marketplace
      </NavLink>
      <NavLink to="/activity" className={cls}>
        <span className="ic">
          <Icon name="clock" size={20} />
        </span>
        Activity
      </NavLink>
    </nav>
  );
}

function useShortcuts(onHelp: () => void, onPalette: () => void) {
  const nav = useNavigate();
  const servers = useServers();
  const toggle = useUi((s) => s.toggleSidebarHidden);
  const loc = useLocation();
  const serverId = /^\/servers\/([^/]+)/.exec(loc.pathname)?.[1] ?? null;
  const chord = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest(
        'input, textarea, select, [contenteditable="true"], .cm-editor, [role="dialog"]',
      );
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
      const inEditor = (e.target as HTMLElement)?.closest?.('.cm-editor');
      if (mod && (e.key.toLowerCase() === 'k' || (e.key === ' ' && !inEditor))) {
        e.preventDefault();
        onPalette();
        return;
      }
      if (!typing && plain && chord.current > Date.now()) {
        chord.current = 0;
        const to = chordTarget(e.key.toLowerCase(), serverId);
        if (to) {
          e.preventDefault();
          nav(to);
        }
        return;
      }
      if (!typing && plain && e.key === '/') {
        // like Minecraft's chat key: jump to the console command box when one is on the page
        const box = document.querySelector<HTMLInputElement>(
          'input[aria-label="Console command"]:not(:disabled)',
        );
        if (box) {
          e.preventDefault();
          box.focus();
        }
        return;
      }
      if (!typing && plain && e.key === 'g') {
        chord.current = Date.now() + 1500;
        return;
      }
      if (!typing && e.key === '?' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onHelp();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !typing) {
        e.preventDefault();
        toggle();
      } else if (e.altKey && /^[1-9]$/.test(e.key)) {
        const s = servers.data?.data[Number(e.key) - 1];
        if (s) {
          e.preventDefault();
          nav(`/servers/${s.uuid}`);
        }
      } else if (e.altKey && e.key === 'ArrowLeft') nav(-1);
      else if (e.altKey && e.key === 'ArrowRight') nav(1);
      else if (e.altKey && e.key.toLowerCase() === 'm') nav('/market');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav, servers.data, toggle, serverId, onHelp, onPalette]);
}

function ShellSkeleton() {
  return (
    <Loading>
      <div style={{ padding: 24, display: 'grid', gap: 12 }}>
        <Skeleton w={220} h={24} r={8} />
        <Skeleton h={80} r={14} />
        <Skeleton h={160} r={14} />
      </div>
    </Loading>
  );
}

/** Auth guard alone, for chrome-less pages such as the pop-out console. */
export function RequireAccount({ children }: { children: React.ReactNode }) {
  const gate = useAuthGate();
  return gate ?? <>{children}</>;
}

function useAuthGate(): React.ReactElement | null {
  const account = useAccount();
  const loc = useLocation();
  if (account.isPending) return <ShellSkeleton />;
  if (account.error) {
    if (account.error instanceof ApiError && (account.error.status === 401 || account.error.status === 403)) {
      return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
    }
    return (
      <div className="loginpg">
        <div className="loginbox" style={{ textAlign: 'center' }}>
          <h2>Panel unavailable</h2>
          <p className="wzsub">Calagopus isn't responding. Try again, or use the classic panel.</p>
          <button type="button" className="pbtn wh pill" onClick={() => account.refetch()}>
            Retry
          </button>
        </div>
      </div>
    );
  }
  const u = account.data;
  // Calagopus 403s every other client route in these states (client/mod.rs IGNORED_REMEDIABLE_PATHS)
  if (u?.require_email_verification && !u.email_verified) return <VerifyEmailGate email={u.email} />;
  if (u?.require_two_factor && !u.two_factor_satisfied && loc.pathname !== '/me') return <TwoFactorGate />;
  return null;
}

/** Auth guard + app chrome (menubar, rail, contextual sidebar, top bar, bottom nav). */
export function AppShell() {
  const gate = useAuthGate();
  const { sidebarHidden, sidebarOpen, setSidebarOpen } = useUi();
  const [help, setHelp] = useState(false);
  const onHelp = useCallback(() => setHelp(true), []);
  const [palette, setPalette] = useState(false);
  const onPalette = useCallback(() => setPalette(true), []);
  useShortcuts(onHelp, onPalette);
  const loc = useLocation();
  const serverId = /^\/servers\/([^/]+)/.exec(loc.pathname)?.[1] ?? null;
  if (gate) return gate;

  return (
    <>
      {help ? <ShortcutHelp onClose={() => setHelp(false)} /> : null}
      {palette ? <Palette serverId={serverId} onClose={() => setPalette(false)} /> : null}
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>
        Skip to content
      </button>
      <MenuBar />
      <OfflineBanner />
      <div className={sidebarHidden ? 'app hidden-side' : 'app'}>
        <Rail />
        <Sidebar />
        {sidebarOpen ? (
          <button
            type="button"
            className="sr"
            aria-label="Close menu"
            onClick={() => setSidebarOpen(false)}
            onFocus={() => setSidebarOpen(false)}
          />
        ) : null}
        <main
          id="main"
          tabIndex={-1}
          className="main"
          onPointerDown={() => sidebarOpen && setSidebarOpen(false)}
        >
          <TopBar onSearch={onPalette} />
          <div className="page">
            <div className="wrap">
              <GlobalAnnouncements />
              <Outlet />
            </div>
          </div>
        </main>
      </div>
      <BottomNav />
    </>
  );
}

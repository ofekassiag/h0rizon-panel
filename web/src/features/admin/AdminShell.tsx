// The admin area's shell, the "Inset" direction (owner, 2026-11-27; outside the design system, styles in
// adminShell.css): AdminSidebar sits on the window, the page sits in a raised card whose header holds the sidebar
// toggle (Ctrl B: icons only), where you are, search, alerts and help. Under 860px the sidebar hides and the toggle
// opens the same tree in a sheet.

import { hasAdmin } from '@h0/core/permissions';
import { EmptyState } from '@h0/ds';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { ChevronRight, CircleHelp, PanelLeft, Search } from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useHideOnScroll } from '@/shell/useHideOnScroll';
import { AdminSidebar } from './AdminSidebar';
import { ProgressTray } from './Tray';
import { Sheet, SheetContent, SheetTitle } from './ui-shad/sheet';

/** Where you are, for the header. A detail page's third entry is its list, linked from the segment before last. */
const NAMES: [RegExp, string, string?][] = [
  [/^\/manage\/?$/, 'Overview'],
  [/^\/manage\/alerts/, 'Alerts'],
  [/^\/manage\/activity/, 'Activity'],
  [/^\/manage\/servers\/./, 'Servers › Server', '/manage/servers'],
  [/^\/manage\/servers/, 'Servers › All servers'],
  [/^\/manage\/users\/./, 'Users › User', '/manage/users'],
  [/^\/manage\/users/, 'Users › All users'],
  [/^\/manage\/sign-in-providers/, 'Users › Sign-in providers'],
  [/^\/manage\/roles\/./, 'Users › Roles › Role', '/manage/roles'],
  [/^\/manage\/roles/, 'Users › Roles'],
  [/^\/manage\/locations/, 'Infrastructure › Locations'],
  [/^\/manage\/mounts/, 'Infrastructure › Mounts'],
  [/^\/manage\/databases/, 'Infrastructure › Databases'],
  [/^\/manage\/devices/, 'Infrastructure › Devices'],
  [/^\/manage\/networking/, 'Infrastructure › Networking'],
  [/^\/manage\/assets/, 'System › Assets'],
  [/^\/manage\/egg-repositories/, 'Software › Egg repositories'],
  [/^\/manage\/egg-configurations/, 'Software › Egg configurations'],
  [/^\/manage\/backups/, 'Backups'],
  [/^\/manage\/database-agents/, 'Database agents'],
  [/^\/manage\/backup-policies/, 'Backups › Policies'],
  [/^\/manage\/system/, 'System › Health and updates'],
  [/^\/manage\/extensions/, 'System › Extensions'],
  [/^\/manage\/eggs\/./, 'Software › Nests & eggs › Egg', '/manage/eggs'],
  [/^\/manage\/eggs/, 'Software › Nests & eggs'],
  [/^\/manage\/nodes\/./, 'Infrastructure › Nodes › Node', '/manage/nodes'],
  [/^\/manage\/nodes/, 'Infrastructure › Nodes'],
  [/^\/manage\/market\/featured/, 'Marketplace › Featured'],
  [/^\/manage\/market\/flags/, 'Marketplace › Flags'],
  [/^\/manage\/market\/sources/, 'Marketplace › Sources'],
  [/^\/manage\/market\/presets/, 'Marketplace › Official presets'],
  [/^\/manage\/market\/badges/, 'Marketplace › Badges'],
  [/^\/manage\/market\/layout/, 'Marketplace › Home layout'],
  [/^\/manage\/market/, 'Marketplace › Moderation'],
  [/^\/manage\/selfserve/, 'Self-serve'],
  [/^\/manage\/settings/, 'Settings'],
  [/^\/manage\/announcements/, 'Settings › Announcements'],
];

const MINI = 'h0:admin-mini';
const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function AdminContent({
  onSearch,
  onHelp,
  bell,
  extras,
}: {
  onSearch: () => void;
  onHelp: () => void;
  /** the alerts popover */
  bell: ReactNode;
  extras?: ReactNode;
}) {
  const loc = useLocation();
  const [sheet, setSheet] = useState(false);
  const [mini, setMini] = useState(() => {
    try {
      return localStorage.getItem(MINI) === '1';
    } catch {
      return false;
    }
  });
  // the sheet closes once a page is picked
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on navigation
  useEffect(() => setSheet(false), [loc.pathname, loc.searchStr]);
  const toggle = () => {
    if (window.matchMedia?.('(max-width: 860px)').matches) {
      setSheet(true);
      return;
    }
    setMini((m) => {
      try {
        localStorage.setItem(MINI, m ? '0' : '1');
      } catch {
        /* private mode */
      }
      return !m;
    });
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b') return;
      if (editable(e.target)) return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const [, label = 'Admin', listTo] = NAMES.find(([re]) => re.test(loc.pathname)) ?? [];
  const parts = label.split(' › ');
  const shell = useRef<HTMLDivElement>(null);
  useHideOnScroll(shell);
  return (
    <div className="ai-tk h0-ai" data-mini={mini ? '' : undefined} ref={shell}>
      <aside className="ai-side">
        <AdminSidebar mini={mini} />
      </aside>
      <div className="ai-frame">
        <header className="ai-top">
          <button
            type="button"
            className="ai-ib"
            onClick={toggle}
            aria-label="Toggle sidebar"
            aria-keyshortcuts="Control+B"
            title="Toggle sidebar (Ctrl B)"
          >
            <PanelLeft aria-hidden />
          </button>
          <span className="ai-vr" aria-hidden="true" />
          <nav className="ai-crumbs" aria-label="You are here">
            {parts.map((p, i) => {
              const last = i === parts.length - 1;
              return (
                <Fragment key={p}>
                  {i ? <ChevronRight aria-hidden /> : null}
                  {last ? (
                    <b aria-current="page">{p}</b>
                  ) : listTo && i === parts.length - 2 ? (
                    <Link to={listTo as never}>{p}</Link>
                  ) : (
                    <span>{p}</span>
                  )}
                </Fragment>
              );
            })}
          </nav>
          <button type="button" className="ai-search" onClick={onSearch} aria-keyshortcuts="Control+K">
            <Search aria-hidden />
            <span>Search servers, users, nodes…</span>
            <kbd>Ctrl K</kbd>
          </button>
          {bell}
          <button type="button" className="ai-ib" onClick={onHelp} aria-label="Help">
            <CircleHelp aria-hidden />
          </button>
        </header>
        <main
          key={loc.pathname}
          id="main"
          className="dk-c ai-main h0-in-up"
          tabIndex={-1}
          data-scroll-restoration-id="main"
        >
          {hasAdmin() ? (
            <Outlet />
          ) : (
            <div className="adm2">
              <EmptyState icon="lock" title="This area is for admins">
                Your account has no admin permissions. Ask the owner if you need some.
              </EmptyState>
            </div>
          )}
        </main>
      </div>
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="left" className="ai-tk ai-sheet gap-0 p-2" aria-describedby={undefined}>
          <SheetTitle className="h0-sr">Admin</SheetTitle>
          <AdminSidebar />
        </SheetContent>
      </Sheet>
      {extras}
      <ProgressTray />
    </div>
  );
}

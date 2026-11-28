// The admin area's shell (design system AdminOverview "Shell"): the panel toolbar on top, AdminSidebar as the one
// navigation, the page beside it. Under 860px the sidebar hides and `.anav-sel` opens the same tree in a sheet.

import { hasAdmin } from '@h0/core/permissions';
import { EmptyState, Icon, RichDialog } from '@h0/ds';
import { Outlet, useLocation } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useHideOnScroll } from '@/shell/useHideOnScroll';
import { AdminSidebar } from './AdminSidebar';
import { ProgressTray } from './Tray';

const NAMES: [RegExp, string][] = [
  [/^\/manage\/?$/, 'Overview'],
  [/^\/manage\/alerts/, 'Alerts'],
  [/^\/manage\/activity/, 'Activity'],
  [/^\/manage\/servers\/./, 'Servers › Server'],
  [/^\/manage\/servers/, 'Servers › All servers'],
  [/^\/manage\/users\/./, 'Users › User'],
  [/^\/manage\/users/, 'Users › All users'],
  [/^\/manage\/sign-in-providers/, 'Users › Sign-in providers'],
  [/^\/manage\/roles\/./, 'Users › Role'],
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
  [/^\/manage\/eggs\/./, 'Software › Egg'],
  [/^\/manage\/eggs/, 'Software › Nests & eggs'],
  [/^\/manage\/nodes\/./, 'Infrastructure › Node'],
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

export function AdminContent({ toolbar, extras }: { toolbar: ReactNode; extras?: ReactNode }) {
  const loc = useLocation();
  const [sheet, setSheet] = useState(false);
  // the sheet closes once a page is picked
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on navigation
  useEffect(() => setSheet(false), [loc.pathname, loc.searchStr]);
  const name = NAMES.find(([re]) => re.test(loc.pathname))?.[1] ?? 'Admin';
  const shell = useRef<HTMLDivElement>(null);
  useHideOnScroll(shell);
  return (
    <div className="dk dks h0-dk h0-adm" ref={shell}>
      {toolbar}
      <AdminSidebar />
      <main
        key={loc.pathname}
        id="main"
        className="dk-c h0-in-up"
        tabIndex={-1}
        data-scroll-restoration-id="main"
      >
        <button
          type="button"
          className="strig anav-sel h0-anav"
          aria-haspopup="dialog"
          onClick={() => setSheet(true)}
        >
          <span>{name}</span>
          <Icon name="chev" size={14} />
        </button>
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
      <RichDialog open={sheet} onOpenChange={setSheet} title="Admin" size="sm" bodyClass="h0-p0">
        <div className="h0-asheet">
          <AdminSidebar />
        </div>
      </RichDialog>
      {extras}
      <ProgressTray />
    </div>
  );
}

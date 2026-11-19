// The account menu's items, laid out as the design system's Menu preview: the account row (avatar, name, email,
// role chip), Settings, Admin area, the Theme radios, then Log out in red last. Used by the panel rail, the phone
// nav and the admin sidebar.
import type { ApiServer } from '@h0/core/api/types';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { type MenuEntry, toast } from '@h0/ds';

/** Ask the open console to focus its filter (and fill it with `q`): Edit › Find in console, the health dialog. */
export const CONSOLE_FIND = 'h0:console-find';
export function findInConsole(q?: string) {
  window.dispatchEvent(new CustomEvent(CONSOLE_FIND, { detail: { q } }));
}

/** Title strip › Edit (DS Menubar README): Undo / Redo, Copy address, Find in console, Rename server. Items that
 *  don't apply on the current page are disabled, not hidden. Undo / Redo live in the file editor's own keys. */
export function editMenuItems(o: {
  current?: ApiServer;
  go: (to: string, search?: Record<string, string>) => void;
}): MenuEntry[] {
  const s = o.current;
  const a = s?.allocation;
  const addr = a ? `${a.ip_alias || a.ip}:${a.port}` : null;
  const id = s?.uuid_short ?? '';
  return [
    { label: 'Undo', icon: 'arrl', shortcut: ['Ctrl', 'Z'], disabled: true, onSelect: () => {} },
    { label: 'Redo', icon: 'arrr', shortcut: ['Ctrl', 'Shift', 'Z'], disabled: true, onSelect: () => {} },
    { kind: 'separator' },
    {
      label: 'Copy address',
      icon: 'copy',
      disabled: !addr,
      onSelect: () => {
        if (!addr) return;
        platform()
          .copy(addr)
          .then(() => toast({ title: 'Address copied', tone: 'ok' }))
          .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
      },
    },
    {
      label: 'Find in console',
      icon: 'search',
      shortcut: ['Ctrl', 'F'],
      disabled: !s || !can(s, 'control.read-console'),
      onSelect: () => {
        o.go(`/servers/${id}`);
        // the console mounts after the route change; ask twice so a cold page still focuses
        setTimeout(() => findInConsole(), 60);
        setTimeout(() => findInConsole(), 400);
      },
    },
    {
      label: 'Rename server…',
      icon: 'edit',
      disabled: !s || !can(s, 'settings.rename'),
      onSelect: () => o.go(`/servers/${id}/settings`),
    },
  ];
}

/** Title strip › Profiles (DS Menubar README): your account with a check, the servers shared with you (the
 *  sub-user view), Add account, Sign out. Calagopus keeps one session per browser, so Add account signs this one
 *  out and opens the sign-in page. */
export function profilesMenuItems(o: {
  name: string;
  email?: string;
  shared: number;
  go: (to: string) => void;
  logout: () => void;
}): MenuEntry[] {
  return [
    { kind: 'label', label: 'Signed in as' },
    {
      kind: 'radio',
      label: o.email ? `${o.name} · ${o.email}` : o.name,
      checked: true,
      onSelect: () => o.go('/me'),
    },
    ...(o.shared
      ? [
          {
            label: `Shared with me (${o.shared})`,
            icon: 'users',
            onSelect: () => o.go('/shared'),
          } as MenuEntry,
        ]
      : []),
    { kind: 'separator' },
    { label: 'Add account…', icon: 'plus', onSelect: o.logout },
    { label: 'Sign out', icon: 'out', danger: true, onSelect: o.logout },
  ];
}

export function accountMenuItems(o: {
  name: string;
  email?: string;
  role?: string | null;
  admin: boolean;
  choice: string;
  setChoice: (c: 'dark' | 'light' | 'charcoal') => void;
  go: (to: string) => void;
  /** the person's creator page (DS AccountMenu "Profile"); left out until the account has loaded */
  profileTo?: string;
  /** extra rows before the theme group (e.g. "Back to the panel") */
  extra?: MenuEntry[];
  classicLabel: string;
  classicHref: string;
  logout: () => void;
}): MenuEntry[] {
  const ini =
    o.name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  return [
    {
      kind: 'me',
      initials: ini,
      name: o.name,
      sub: o.email,
      chip: o.role ?? undefined,
      onSelect: () => o.go('/me'),
    },
    ...(o.profileTo
      ? [{ label: 'Profile', icon: 'users', onSelect: () => o.go(o.profileTo as string) } as MenuEntry]
      : []),
    { label: 'Settings', icon: 'gear', onSelect: () => o.go('/me') },
    ...(o.admin
      ? [{ label: 'Admin area', icon: 'shield', end: 'out', onSelect: () => o.go('/manage') } as MenuEntry]
      : []),
    ...(o.extra ?? []),
    { label: o.classicLabel, icon: 'out', onSelect: () => location.assign(o.classicHref) },
    { kind: 'separator' },
    { kind: 'label', label: 'Theme' },
    ...(['dark', 'light', 'charcoal'] as const).map(
      (c): MenuEntry => ({
        kind: 'radio',
        label: c[0]?.toUpperCase() + c.slice(1),
        checked: o.choice === c,
        onSelect: () => o.setChoice(c),
      }),
    ),
    { kind: 'separator' },
    { label: 'Log out', icon: 'out', danger: true, onSelect: o.logout },
  ];
}

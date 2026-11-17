// The account menu's items, laid out as the design system's Menu preview: the account row (avatar, name, email,
// role chip), Settings, Admin area, the Theme radios, then Log out in red last. Used by the panel rail, the phone
// nav and the admin sidebar.
import type { MenuEntry } from '@h0/ds';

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

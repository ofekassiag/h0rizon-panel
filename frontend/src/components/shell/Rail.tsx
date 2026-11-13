import { Link, NavLink, useNavigate, useParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Dot, describeStatus } from '@/components/ui/Status';
import { useLogout } from '@/features/auth/session';
import { useAccount, useResources, useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { monogram, tileColor } from '@/lib/hue';
import { useRedact } from '@/lib/redact';
import { useUi } from '@/stores/ui';

function RailServer({ server, active, index }: { server: ApiServer; active: boolean; index: number }) {
  const res = useResources(server.uuid);
  const info = describeStatus(server, res.data?.state);
  return (
    <Link
      to={`/servers/${server.uuid}`}
      className={active ? 'st on' : 'st'}
      style={{ background: tileColor(server.name), textDecoration: 'none' }}
      title={`${server.name} — ${info.label}${index < 9 ? ` (Alt+${index + 1})` : ''}`}
      aria-label={`${server.name}, ${info.label}`}
      aria-current={active ? 'page' : undefined}
    >
      {monogram(server.name)}
      <Dot tone={info.tone} />
    </Link>
  );
}

export function AccountMenu({ placement = 'right-end' }: { placement?: 'right-end' | 'bottom-end' }) {
  const account = useAccount();
  const { theme, toggleTheme } = useUi();
  const redact = useRedact();
  const logout = useLogout();
  const nav = useNavigate();
  const u = account.data;
  const initials = (u?.username ?? '?').slice(0, 2).toUpperCase();
  return (
    <Menu
      label="Account"
      placement={placement}
      trigger={(p) => (
        <button type="button" className="avatar" aria-label="Account menu" {...p}>
          {u?.avatar ? <img src={u.avatar} alt="" /> : initials}
        </button>
      )}
      entries={[
        {
          type: 'header',
          content: (
            <>
              <span className="av">{initials}</span>
              <span>
                <b>{u?.username}</b>
                <small>{u?.admin ? 'Administrator' : (u?.email ?? '')}</small>
              </span>
            </>
          ),
        },
        { type: 'sep' },
        { type: 'item', label: 'Account settings', icon: 'gear', onSelect: () => nav('/me') },
        {
          type: 'item',
          label: 'Theme',
          icon: 'sun',
          hint: theme === 'dark' ? 'Dark' : 'Light',
          onSelect: toggleTheme,
        },
        {
          type: 'item',
          label: 'Hide IP addresses',
          icon: 'lock',
          hint: redact.on ? 'On' : 'Off',
          onSelect: () => redact.set(!redact.on),
        },
        ...(u?.admin
          ? [
              {
                type: 'item' as const,
                label: 'Self-serve servers',
                icon: 'plus' as const,
                onSelect: () => nav('/manage/selfserve'),
              },
              {
                type: 'item' as const,
                label: 'Marketplace moderation',
                icon: 'store' as const,
                onSelect: () => nav('/manage/market'),
              },
              {
                type: 'item' as const,
                label: 'Admin area',
                icon: 'shield' as const,
                onSelect: () => window.open('https://old.ofekassiag.com/admin', '_blank', 'noopener'),
              },
            ]
          : []),
        {
          type: 'item',
          label: 'Classic panel',
          icon: 'panel',
          onSelect: () => window.open('https://old.ofekassiag.com', '_blank', 'noopener'),
        },
        { type: 'sep' },
        { type: 'item', label: 'Log out', icon: 'out', onSelect: logout },
      ]}
    />
  );
}

export function Rail() {
  const servers = useServers();
  const { id } = useParams();
  return (
    <nav className="rail" aria-label="Global">
      <NavLink
        to="/"
        end
        className={({ isActive }) => (isActive ? 'b on' : 'b')}
        aria-label="Dashboard"
        title="Dashboard"
      >
        <Icon name="home" size={20} />
      </NavLink>
      <NavLink
        to="/activity"
        className={({ isActive }) => (isActive ? 'b on' : 'b')}
        aria-label="Activity"
        title="Activity"
      >
        <Icon name="clock" size={20} />
      </NavLink>
      <NavLink
        to="/market"
        className={({ isActive }) => (isActive ? 'b on' : 'b')}
        aria-label="Marketplace"
        title="Marketplace"
      >
        <Icon name="store" size={20} />
      </NavLink>
      <hr />
      {(servers.data?.data ?? []).map((s, i) => (
        <RailServer key={s.uuid} server={s} active={s.uuid === id} index={i} />
      ))}
      <span className="sp" />
      <AccountMenu />
    </nav>
  );
}

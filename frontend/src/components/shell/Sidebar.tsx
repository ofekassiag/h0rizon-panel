import { NavLink, useLocation, useParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Dot, describeStatus } from '@/components/ui/Status';
import { useActiveInstanceMeta, useGameRoot } from '@/features/instances/gameRoot';
import { softwareLabel } from '@/features/instances/model';
import { useResources, useServer, useServers } from '@/lib/api/queries';
import { monogram, tileColor } from '@/lib/hue';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { useUi } from '@/stores/ui';
import { SERVER_SECTIONS } from './nav';

const rowCls = ({ isActive }: { isActive: boolean }) => (isActive ? 'row on' : 'row');

function ServerNav({ id }: { id: string }) {
  const server = useServer(id);
  const res = useResources(id);
  const s = server.data;
  const close = useUi((u) => u.setSidebarOpen);
  const redact = useRedact((x) => x.on);
  // on instance servers the egg name says nothing about what runs: show the active instance instead
  const game = useGameRoot(s);
  const meta = useActiveInstanceMeta(s, game);
  if (!s) return null;
  const info = describeStatus(s, res.data?.state);
  const addr = s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : '—';
  return (
    <>
      {SERVER_SECTIONS.filter((sec) => !sec.perm || can(s, sec.perm)).map((sec) => (
        <NavLink
          key={sec.id}
          to={`/servers/${id}${sec.id ? `/${sec.id}` : ''}`}
          end={sec.id === ''}
          className={rowCls}
          onClick={() => close(false)}
        >
          <Icon name={sec.icon} />
          <span className="lbl">{sec.label}</span>
        </NavLink>
      ))}
      <div className="sec">Details</div>
      <div className="det">
        <span>Status</span>
        <span>
          <Dot tone={info.tone} /> {info.label}
        </span>
        <span>Address</span>
        <span className="mono">{redact ? maskAddress(addr) : addr}</span>
        <span>Node</span>
        <span>{s.node_name}</span>
        {meta.data ? (
          <>
            <span>Instance</span>
            <span>{meta.data.name || game.instance}</span>
            <span>Software</span>
            <span>
              {softwareLabel(meta.data.software)} {meta.data.version}
            </span>
          </>
        ) : (
          <>
            <span>Software</span>
            <span>{s.egg.name}</span>
          </>
        )}
      </div>
    </>
  );
}

function GlobalNav() {
  const servers = useServers();
  const loc = useLocation();
  const close = useUi((u) => u.setSidebarOpen);
  return (
    <>
      <NavLink to="/" end className={rowCls} onClick={() => close(false)}>
        <Icon name="home" />
        <span className="lbl">Overview</span>
      </NavLink>
      <NavLink to="/activity" className={rowCls} onClick={() => close(false)}>
        <Icon name="clock" />
        <span className="lbl">Activity</span>
      </NavLink>
      <NavLink to="/market" className={rowCls} onClick={() => close(false)}>
        <Icon name="store" />
        <span className="lbl">Marketplace</span>
      </NavLink>
      <div className="sec">Servers</div>
      {(servers.data?.data ?? []).map((s) => (
        <NavLink
          key={s.uuid}
          to={`/servers/${s.uuid}`}
          className={rowCls}
          onClick={() => close(false)}
          aria-current={loc.pathname.startsWith(`/servers/${s.uuid}`) ? 'page' : undefined}
        >
          <span className="tile" style={{ background: tileColor(s.name) }}>
            {monogram(s.name)}
          </span>
          <span className="lbl">{s.name}</span>
        </NavLink>
      ))}
      {servers.data && servers.data.data.length === 0 ? <div className="sec">No servers yet</div> : null}
    </>
  );
}

export function Sidebar() {
  const { id } = useParams();
  const server = useServer(id ?? '');
  const { sidebarOpen, setSidebarOpen } = useUi();
  const title = id ? (server.data?.name ?? 'Server') : 'Dashboard';
  return (
    <aside className={sidebarOpen ? 'side open' : 'side'} aria-label="Section navigation">
      <div className="sh">
        <span className="t">{title}</span>
        <button
          type="button"
          className="b top-close"
          aria-label="Close menu"
          onClick={() => setSidebarOpen(false)}
        >
          <Icon name="x" />
        </button>
      </div>
      <nav className="list">{id ? <ServerNav id={id} /> : <GlobalNav />}</nav>
    </aside>
  );
}

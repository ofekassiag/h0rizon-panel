import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { WhatsNew } from '@/features/market/WhatsNew';
import { eventLabel } from '@/lib/activity';
import { api, unwrap } from '@/lib/api/client';
import { qk, useAccount, useAccountActivity, useServers } from '@/lib/api/queries';
import { bytes } from '@/lib/format';
import { ago } from '@/lib/time';
import { FirstRun, NewServerButton } from './NewServer';
import { ServersSection } from './ServersSection';

function useFleetStats(ids: string[]) {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: qk.resources(id),
      queryFn: () =>
        unwrap(api.GET('/api/client/servers/{server}/resources', { params: { path: { server: id } } })).then(
          (d) => d.resources,
        ),
      refetchInterval: 10_000,
    })),
  });
  const data = results.flatMap((r) => (r.data ? [r.data] : []));
  const running = data.filter((r) => r.state === 'running');
  return {
    online: running.length,
    cpu: running.length ? running.reduce((a, r) => a + r.cpu_absolute, 0) / running.length : 0,
    mem: data.reduce((a, r) => a + r.memory_bytes, 0),
    disk: data.reduce((a, r) => a + r.disk_bytes, 0),
    loaded: results.every((r) => !r.isPending),
  };
}

export function Dashboard() {
  const account = useAccount();
  const servers = useServers();
  const list = servers.data?.data ?? [];
  const stats = useFleetStats(list.map((s) => s.uuid));
  const activity = useAccountActivity(6);
  const u = account.data;
  const canSeeOther = !!u && (u.admin || (u.role?.admin_permissions ?? []).includes('servers.read'));
  const firstRun = !!servers.data && servers.data.total === 0 && !!u && !canSeeOther;

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Welcome back, {account.data?.username}</h2>
          <p className="mute">
            {firstRun
              ? 'No servers yet.'
              : servers.data
                ? `${stats.online} of ${list.length} servers online`
                : 'Loading servers…'}
          </p>
        </div>
        {firstRun ? null : <NewServerButton account={account.data} />}
      </div>

      {firstRun ? (
        <FirstRun account={u} />
      ) : (
        <>
          <div className="stats">
            {[
              ['Servers online', servers.data ? `${stats.online} / ${list.length}` : '—'],
              ['CPU (avg, running)', stats.loaded ? `${stats.cpu.toFixed(1)}%` : '—'],
              ['Memory in use', stats.loaded ? bytes(stats.mem) : '—'],
              ['Disk used', stats.loaded ? bytes(stats.disk) : '—'],
            ].map(([k, v]) => (
              <div key={k} className="card stat">
                <small>{k}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>

          <h3 className="sec2">Servers</h3>
          <ServersSection />
          <WhatsNew />
        </>
      )}

      <div className="cols">
        <div className="card">
          <h3>
            Recent activity{' '}
            <Link to="/activity" className="cap">
              View all
            </Link>
          </h3>
          {activity.isPending ? (
            <Skeleton h={90} r={10} />
          ) : activity.error ? (
            <ErrorState error={activity.error} onRetry={() => activity.refetch()} />
          ) : activity.data.data.length === 0 ? (
            <p className="mute">Nothing yet.</p>
          ) : (
            <div className="tbl">
              {activity.data.data.map((a) => (
                <div
                  key={`${a.created}-${a.event}`}
                  className="tr"
                  style={{ gridTemplateColumns: '1fr auto', padding: '4px 0' }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.event}>
                    {eventLabel(a.event)}
                  </span>
                  <span className="cap" title={new Date(a.created).toLocaleString()}>
                    {ago(a.created)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

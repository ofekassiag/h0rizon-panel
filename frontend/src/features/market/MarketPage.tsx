import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ServerAddons } from '@/features/addons/AddonsPage';
import { useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';

const LAST = 'h0.market.server';
const remembered = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
const remember = (id: string) => {
  try {
    localStorage.setItem(LAST, id);
  } catch {
    /* private mode: just don't remember */
  }
};

/** Servers you can install add-ons on (same permissions as the server's Add-ons page). */
export const canInstallAddons = (s: ApiServer) =>
  can(s, 'files.create') && can(s, 'files.read') && can(s, 'files.read-content');

/**
 * Marketplace (`/market`): the Modrinth add-on browser with a server picker, for people who start from "I want this
 * plugin" rather than from a server. The selected server is in the URL (`?server=`) and remembered per browser.
 */
export function MarketPage() {
  const servers = useServers();
  const [params, setParams] = useSearchParams();
  const usable = useMemo(
    () => ((servers.data?.data ?? []) as ApiServer[]).filter(canInstallAddons),
    [servers.data],
  );
  if (servers.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (servers.error) return <ErrorState error={servers.error} onRetry={() => servers.refetch()} />;
  if (!usable.length)
    return (
      <EmptyState>
        Plugins and mods are installed into a server, and none of yours lets you add files.{' '}
        <Link to="/">Back to the dashboard</Link>
      </EmptyState>
    );
  const wanted = params.get('server') ?? remembered();
  const sel = usable.find((s) => s.uuid === wanted) ?? usable[0];
  if (!sel) return null;
  const pick = (id: string) => {
    remember(id);
    setParams({ server: id }, { replace: true });
  };
  return (
    <>
      <div className="hdr">
        <div className="grow">
          <h2>Marketplace</h2>
          <p className="mute">
            Plugins and mods from Modrinth. The server downloads them itself and they're checked against
            Modrinth's checksum.
          </p>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
          <span className="cap">Install into</span>
          <select
            className="inp"
            aria-label="Install into"
            value={sel.uuid}
            onChange={(e) => pick(e.target.value)}
          >
            {usable.map((s) => (
              <option key={s.uuid} value={s.uuid}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ServerAddons key={sel.uuid} id={sel.uuid} embedded />
    </>
  );
}

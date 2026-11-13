import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getHome } from '@/lib/marketCatalog';
import { getLibrary } from '@/lib/marketEngine';
import { itemPath, ListingIcon } from './components';

/**
 * Dashboard "What's new" (§13 #16): updates and security warnings for content on your servers (library, v0.7) and
 * what's trending in the marketplace (v0.6). Hidden when neither route exists or there's nothing to say.
 */
export function WhatsNew() {
  const lib = useQuery({
    queryKey: ['market', 'library', true],
    queryFn: () => getLibrary({ has_update: true }).catch(() => null),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const home = useQuery({
    queryKey: ['market', 'home', 'plugin'],
    queryFn: () => getHome('plugin').catch(() => null),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const updates = lib.data ?? [];
  const flagged = updates.filter((r) => r.flag);
  const trending = home.data?.find((s) => s.id === 'trending')?.items.slice(0, 3) ?? [];
  if (!updates.length && !trending.length) return null;
  return (
    <div className="card mk-whatsnew">
      <h3>
        Marketplace{' '}
        <Link to="/market" className="cap">
          Open
        </Link>
      </h3>
      {flagged.length ? (
        <p className="bad">
          {flagged.length} item{flagged.length === 1 ? '' : 's'} on your servers{' '}
          {flagged.length === 1 ? 'has' : 'have'} a security warning.{' '}
          <Link to="/market/library?tab=updates">Review</Link>
        </p>
      ) : null}
      {updates.length ? (
        <p>
          {updates.length} update{updates.length === 1 ? '' : 's'} available for your servers.{' '}
          <Link to="/market/library?tab=updates">See updates</Link>
        </p>
      ) : null}
      {trending.length ? (
        <>
          <small className="mute">Trending plugins</small>
          <div className="lst">
            {trending.map((h) => (
              <Link
                key={h.project_id}
                to={itemPath(h.provider ?? 'modrinth', h.project_id, 'plugin')}
                className="lr"
                style={{ color: 'var(--text)', textDecoration: 'none' }}
              >
                <ListingIcon url={h.icon_url} size={28} />
                <span className="grow mk-ell">{h.title}</span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

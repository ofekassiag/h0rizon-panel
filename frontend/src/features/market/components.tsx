import { Link } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import type { ProviderId } from '@/lib/market';
import { type CategoryId, compactNumber, httpsOnly, type Listing } from '@/lib/marketCatalog';
import { COMPAT_LABEL, type CompatStatus } from './compat';

export const PROVIDER_NAME: Record<ProviderId, string> = {
  modrinth: 'Modrinth',
  hangar: 'Hangar',
  curseforge: 'CurseForge',
};

export const itemPath = (provider: ProviderId, id: string, category?: CategoryId | null) =>
  `/market/p/${provider}/${encodeURIComponent(id)}${category ? `?category=${category}` : ''}`;

export function ListingIcon({ url, size = 44 }: { url?: string | null; size?: number }) {
  const src = httpsOnly(url);
  return src ? (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="mk-icon"
      style={{ width: size, height: size }}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  ) : (
    <span className="mk-icon tile" style={{ width: size, height: size }} aria-hidden>
      <Icon name="box" />
    </span>
  );
}

/** Status pill; colour is never the only signal (the label is always there). */
export function CompatBadge({ status, compact = false }: { status: CompatStatus; compact?: boolean }) {
  const icon =
    status === 'compatible'
      ? 'check'
      : status === 'incompatible'
        ? 'x'
        : status === 'unknown'
          ? 'help'
          : 'up';
  return (
    <span className={`mk-compat ${status}`} title={COMPAT_LABEL[status]}>
      <Icon name={icon} size={14} />
      {compact && status === 'compatible' ? null : <span>{COMPAT_LABEL[status]}</span>}
    </span>
  );
}

export function ListingCard({
  item,
  provider,
  category,
  compat,
}: {
  item: Listing;
  provider: ProviderId;
  category: CategoryId;
  compat?: CompatStatus;
}) {
  const p = item.provider ?? provider;
  return (
    <Link to={itemPath(p, item.project_id, item.category ?? category)} className="mk-card card">
      <div className="mk-card-top">
        <ListingIcon url={item.icon_url} />
        <div style={{ minWidth: 0 }}>
          <b className="mk-title">{item.title}</b>
          <small className="mute mk-ell">by {item.author || 'unknown'}</small>
        </div>
      </div>
      <p className="mk-desc">{item.description}</p>
      <div className="mk-meta">
        <span title="Downloads">
          <Icon name="download" size={14} /> {compactNumber(item.downloads)}
        </span>
        {item.follows != null ? (
          <span title="Followers">
            <Icon name="star" size={14} /> {compactNumber(item.follows)}
          </span>
        ) : null}
        <span className="mk-src">{PROVIDER_NAME[p]}</span>
        {compat && compat !== 'unknown' ? <CompatBadge status={compat} compact /> : null}
      </div>
    </Link>
  );
}

/** URL search-param updater for `setParams(setParam('q', 'x'))`; `null` removes the key. */
export const setParam = (k: string, v: string | null) => (p: URLSearchParams) => {
  if (v === null) p.delete(k);
  else p.set(k, v);
  return p;
};

export function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="mk-grid">{children}</div>;
}

export function Rail({
  title,
  more,
  children,
}: {
  title: string;
  more?: { to: string; label?: string };
  children: React.ReactNode;
}) {
  return (
    <section className="mk-rail" aria-label={title}>
      <div className="hdr">
        <div>
          <h3>{title}</h3>
        </div>
        {more ? (
          <Link to={more.to} className="pbtn ol">
            {more.label ?? 'See all'}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

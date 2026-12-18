// The Marketplace's Watching tab, built to tools/prototypes/market/fused.html `watching()` (D-046): the add-ons you
// watch as numbered rows (icon, name with the newest version the panel saw in blue, when it was checked), with
// Changelog and Stop. A watched add-on's new version rings the bell (the `watch` notification). Data:
// GET market/watches (@h0/core/marketSocial). Styles: social.css.

import { unwatch, type Watched } from '@h0/core/marketSocial';
import { ago } from '@h0/core/time';
import { Skeleton, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AddonIcon, addonLink } from './Collections';
import { useMarketCopy } from './i18n';
import { socialKey, useWatches, watchesKey } from './social';
import './social.css';

export function WatchingList() {
  const copy = useMarketCopy();
  const q = useWatches();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const stop = async (w: Watched) => {
    const k = `${w.provider}:${w.project_id}`;
    setBusy(k);
    try {
      const s = await unwatch(w.provider, w.project_id);
      qc.setQueryData(socialKey(w), s);
      qc.setQueryData<Watched[] | null>(watchesKey, (l) =>
        l ? l.filter((x) => x.provider !== w.provider || x.project_id !== w.project_id) : l,
      );
      toast({ title: `Stopped watching ${w.title ?? w.project_id}`, tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: watchesKey });
    }
  };
  const list = q.data ?? [];
  if (q.isPending) return <Skeleton w="100%" h={200} />;
  if (q.isError)
    return (
      <div className="mf-empty">
        {q.error.message}{' '}
        <button type="button" className="mf-btn" onClick={() => void q.refetch()}>
          {copy('Retry', 'נסה שוב')}
        </button>
      </div>
    );
  if (q.data === null) return <div className="mf-empty">Watching isn’t available on this panel yet.</div>;
  if (!list.length)
    return <div className="mf-empty">Nothing yet. Press Watch or the star on any add-on.</div>;
  return (
    <>
      {list.map((w, n) => {
        const title = w.title || w.project_id;
        const link = addonLink(w.provider, w.project_id, w.category);
        const k = `${w.provider}:${w.project_id}`;
        const when = w.checked
          ? `Checked ${ago(w.checked)}`
          : w.provider === 'spigot' || w.provider === 'local'
            ? `Watching since ${ago(w.created)} · new versions aren’t checked for this source`
            : `Watching since ${ago(w.created)} · first check within 6 hours`;
        const name = (
          <>
            <b dir="auto">
              {title}
              {w.latest_version_number ? <span className="v"> {w.latest_version_number}</span> : null}
            </b>
            <small>{when}</small>
          </>
        );
        return (
          <div key={k} className="mf-crow">
            <span className="cn">{String(n + 1).padStart(2, '0')}</span>
            <span className="cic">
              <AddonIcon title={title} url={w.icon_url} size={40} r={10} />
            </span>
            {link ? (
              <Link className="cw" {...link}>
                {name}
              </Link>
            ) : (
              <span className="cw">{name}</span>
            )}
            <span />
            <span className="cgt">
              {link ? (
                <Link
                  className="mf-btn xs"
                  {...link}
                  search={{ category: w.category, tab: 'changelog' } as never}
                  aria-label={`${w.provider === 'local' ? copy('View details', 'פרטים') : copy('Changelog of', 'יומן שינויים של')} ${title}`}
                >
                  {w.provider === 'local' ? copy('View details', 'פרטים') : copy('Changelog', 'יומן שינויים')}
                </Link>
              ) : null}
              <button
                type="button"
                className="mf-btn xs ghost"
                disabled={busy === k}
                aria-label={`Stop watching ${title}`}
                onClick={() => void stop(w)}
              >
                {copy('Stop', 'הפסקת מעקב')}
              </button>
            </span>
          </div>
        );
      })}
    </>
  );
}

export function WatchingPage() {
  return (
    <div className="scr mkf mf-socp">
      <div className="mf-sec">
        <h1>Watching</h1>
        <p>You get a bell when these release a new version</p>
      </div>
      <WatchingList />
    </div>
  );
}

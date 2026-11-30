// SpigotMC plugins (Spiget, owner request 2026-11-17): the install dialog and the item page. The extension's engine
// doesn't know SpigotMC, so a Spigot-only plugin is installed the simple way: Wings downloads the jar into the
// target's `plugins/` folder (core `files/pull`, in the foreground). No dependency resolution or restore point:
// the dialog says so. External and premium resources can't be downloaded and open on SpigotMC instead.

import { api, unwrap } from '@h0/core/api/client';
import { compactNumber } from '@h0/core/marketCatalog';
import { hueOf, type MarketTarget } from '@h0/core/marketCompat';
import { getReviewRules } from '@h0/core/marketPresets';
import { cleanDescription } from '@h0/core/marketText';
import { platform } from '@h0/core/platform';
import {
  getSpigot,
  getSpigotAuthor,
  getSpigotReviews,
  spigotDownload,
  spigotPage,
  toListing,
} from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, RichDialog, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { Markdown } from '@/shell/Markdown';
import { Stars } from './Community';
import { compat, useChecks } from './checked';
import { targetLabel, useMarketTarget } from './target';

export interface SpigotItem {
  id: number;
  title: string;
  author: string;
  downloads: number;
  icon: string | null;
}

/** A plugin file name from the resource name: letters, digits, dot, dash and underscore only. */
export const jarName = (title: string, id: number) =>
  `${title.replace(/[^A-Za-z0-9._-]+/g, '').slice(0, 48) || `spigot-${id}`}.jar`;

export async function installSpigot(t: MarketTarget, item: { id: number; title: string }) {
  const dir = `${t.root.replace(/\/$/, '')}/plugins`;
  await unwrap(
    api.POST('/api/client/servers/{server}/files/create-directory', {
      params: { path: { server: t.server } },
      body: { root: t.root || '/', name: 'plugins' },
    }),
  ).catch(() => undefined);
  await unwrap(
    api.POST('/api/client/servers/{server}/files/pull', {
      params: { path: { server: t.server } },
      body: { root: dir, url: spigotDownload(item.id), name: jarName(item.title, item.id), foreground: true },
    }),
  );
}

export function SpigotInstallDialog({
  item,
  target,
  onClose,
}: {
  item: SpigotItem | null;
  target: MarketTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!item || !target) return;
    setBusy(true);
    try {
      await installSpigot(target, item);
      toast({ title: `${item.title} installed`, description: 'Restart the server to load it.', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['server', target.server, 'content'] });
      onClose();
    } catch (e) {
      toast({ title: 'Install failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title={`Install ${item?.title ?? ''}`}
      description="from SpigotMC"
      icon="plug"
      iconTone="acc"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" busy={busy} disabled={!target} onClick={() => void go()}>
            Install
          </Button>
        </>
      }
    >
      <dl className="kvl" style={{ margin: 0 }}>
        <div>
          <dt>Into</dt>
          <dd>{targetLabel(target)}</dd>
        </div>
        <div>
          <dt>File</dt>
          <dd className="mono">plugins/{item ? jarName(item.title, item.id) : ''}</dd>
        </div>
      </dl>
      <p className="hint" style={{ margin: 0 }}>
        SpigotMC plugins are downloaded as they are: nothing else it needs is added and no restore point is
        made. Only install plugins you trust.
      </p>
    </RichDialog>
  );
}

/** `/market/spigot/:id`: a SpigotMC resource on the MarketItemPage layout (header, description, Install card). */
export function SpigotItemPage() {
  useChecks();
  const { id } = useParams({ strict: false }) as { id: string };
  const rid = Number.parseInt(id, 10);
  const t = useMarketTarget();
  const [install, setInstall] = useState<SpigotItem | null>(null);
  const q = useQuery({
    queryKey: ['market', 'spigot', rid],
    queryFn: ({ signal }) => getSpigot(rid, signal),
    enabled: rid > 0,
    retry: false,
  });
  const author = useQuery({
    queryKey: ['market', 'spigot', 'author', q.data?.author],
    queryFn: ({ signal }) => getSpigotAuthor(q.data?.author ?? 0, signal),
    enabled: !!q.data?.author,
    staleTime: 3_600_000,
    retry: false,
  });
  if (q.isPending) return <Skeleton w="100%" h={320} />;
  const d = q.data;
  if (q.isError || !d)
    return (
      <EmptyState icon="store" title="This plugin isn’t here">
        {q.isError ? (q.error as Error).message : null}{' '}
        <Link className="lnk" to="/market" search={{ category: 'plugin' } as never}>
          Back to plugins
        </Link>
      </EmptyState>
    );
  const l = toListing(d, author.data);
  const v = compat(l, 'plugin', t.target);
  const canGet = !d.external && !d.premium;
  return (
    <div className="scr">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/market">
          Marketplace
        </Link>
        <Icon name="chevr" size={12} />
        <Link className="cr" to="/market" search={{ category: 'plugin' } as never}>
          Plugins
        </Link>
        <Icon name="chevr" size={12} />
        <span className="cr cur">{d.name}</span>
      </nav>
      <div className="itm-h">
        <span className="ptile cov" style={{ ['--h' as string]: hueOf(d.name) }}>
          {d.icon ? (
            <img src={d.icon} alt="" width={64} height={64} style={{ borderRadius: 12 }} />
          ) : (
            <Icon name="plug" size={26} />
          )}
        </span>
        <div className="grow">
          <h2>{d.name}</h2>
          <div className="mute">{d.tag}</div>
          <div className="ex" style={{ marginTop: 6, gap: 14, fontSize: 13 }}>
            <span className="mute">by {author.data ?? 'a SpigotMC author'}</span>
            <span className="mute">
              <Icon name="download" size={12} /> {compactNumber(d.downloads)}
            </span>
            {d.rating ? (
              <span className="mute">
                <Icon name="star" size={12} /> {d.rating.average.toFixed(1)} ({compactNumber(d.rating.count)})
              </span>
            ) : null}
            {d.updated ? <span className="mute">Updated {ago(d.updated)}</span> : null}
            <span className="chip">SpigotMC</span>
          </div>
        </div>
      </div>
      <div className="two" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px' }}>
        <div className="card prose" style={{ padding: '16px 20px' }}>
          <Markdown
            rich
            text={cleanDescription(d.html, d.name, 20_000, { rich: true }) || d.tag || 'No description.'}
          />
          <SpigotReviews id={d.id} rating={d.rating} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card" style={{ padding: 16, display: 'grid', gap: 10 }}>
            <span className={`cmp ${v.tone}`}>
              <Icon name={v.tone === 'ok' ? 'check' : v.tone === 'no' ? 'x' : 'help'} size={13} />
              {v.text}
            </span>
            {canGet ? (
              <Button
                variant="primary"
                className="wfull"
                disabled={!t.target || v.action === 'none'}
                onClick={() =>
                  setInstall({
                    id: d.id,
                    title: d.name,
                    author: author.data ?? '',
                    downloads: d.downloads,
                    icon: d.icon,
                  })
                }
              >
                Install
              </Button>
            ) : (
              <span className="hint">
                {d.premium
                  ? 'A paid plugin: buy it on SpigotMC.'
                  : 'Hosted outside SpigotMC: download it from its page.'}
              </span>
            )}
            <Button
              variant="outline"
              icon="out"
              className="wfull"
              onClick={() => platform().openExternal(spigotPage(d.id))}
            >
              Open on SpigotMC
            </Button>
          </div>
          <div className="card" style={{ padding: 16 }}>
            <div className="side-h" style={{ marginBottom: 8 }}>
              <h3>Tested on</h3>
            </div>
            <span className="mute">{d.tested.length ? d.tested.join(', ') : 'Not stated'}</span>
          </div>
        </div>
      </div>
      <SpigotInstallDialog item={install} target={t.target} onClose={() => setInstall(null)} />
    </div>
  );
}

/** SpigotMC's own reviews (D-046 phase 3), read by the browser from Spiget like the rest of this page; an admin can
 * turn them off (Marketplace › Moderation › Rules). Replies go to SpigotMC: this panel can't post there. */
function SpigotReviews({ id, rating }: { id: number; rating: { count: number; average: number } | null }) {
  const [page, setPage] = useState(1);
  const rules = useQuery({
    queryKey: ['market', 'review-rules'],
    queryFn: getReviewRules,
    staleTime: 300_000,
  });
  const on = rules.data?.import_spigot ?? false;
  const q = useQuery({
    queryKey: ['market', 'spigot', id, 'reviews', page],
    queryFn: ({ signal }) => getSpigotReviews(id, page, 10, signal),
    enabled: on,
    retry: false,
    staleTime: 600_000,
  });
  const authors = [...new Set((q.data?.reviews ?? []).map((r) => r.author).filter((a): a is number => !!a))];
  const names = useQueries({
    queries: authors.map((a) => ({
      queryKey: ['market', 'spigot', 'author', a],
      queryFn: ({ signal }: { signal: AbortSignal }) => getSpigotAuthor(a, signal),
      staleTime: 3_600_000,
      retry: false,
    })),
  });
  const nameOf = (a: number | null) => (a ? names[authors.indexOf(a)]?.data : null) ?? 'A SpigotMC member';
  if (rules.isPending) return null;
  return (
    <section className="spr" aria-label="Reviews from SpigotMC">
      <div className="spr-h">
        <h3>Reviews</h3>
        {rating ? (
          <span className="mute">
            <Stars value={rating.average} /> {rating.average.toFixed(1)} · {compactNumber(rating.count)} on
            SpigotMC
          </span>
        ) : null}
      </div>
      {!on ? (
        <p className="mute">SpigotMC reviews are turned off on this panel.</p>
      ) : q.isPending ? (
        <Skeleton w="100%" h={120} />
      ) : q.isError ? (
        <p className="mute">SpigotMC’s reviews couldn’t be loaded. {(q.error as Error).message}</p>
      ) : !q.data.reviews.length ? (
        <p className="mute">No reviews on SpigotMC yet.</p>
      ) : (
        <>
          {q.data.reviews.map((r) => (
            <article key={r.id} className="spr-r">
              <div className="ex" style={{ gap: 10 }}>
                <span className="h0-rv-av" aria-hidden="true">
                  {nameOf(r.author).slice(0, 1).toUpperCase()}
                </span>
                <b>{nameOf(r.author)}</b>
                <Stars value={r.rating} />
                <span className="mf-chip" title="Imported from SpigotMC">
                  From SpigotMC
                </span>
                <span className="mute" style={{ marginInlineStart: 'auto' }}>
                  {r.date ? ago(r.date) : ''}
                  {r.version ? ` · on ${r.version}` : ''}
                </span>
              </div>
              {r.text ? <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{r.text}</p> : null}
              {r.reply ? (
                <blockquote className="spr-reply">
                  <b>The author replied</b>
                  <span style={{ whiteSpace: 'pre-wrap' }}>{r.reply}</span>
                </blockquote>
              ) : null}
            </article>
          ))}
          <div className="ex" style={{ gap: 8 }}>
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Newer
            </Button>
            <span className="mute">
              Page {page} of {q.data.pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= q.data.pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Older
            </Button>
            <Button
              variant="link"
              size="sm"
              icon="out"
              style={{ marginInlineStart: 'auto' }}
              onClick={() => platform().openExternal(`${spigotPage(id)}reviews`)}
            >
              Reply on SpigotMC
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

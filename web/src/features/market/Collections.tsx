// The Marketplace's Collections tab and a collection's page, built to tools/prototypes/market/fused.html
// `collections()`, `collCard()` and `collPage()` (D-046): your collections and the public ones as cards with an icon
// mosaic, a dashed "New collection" card; a collection's page with its mosaic, name, Delete or Make a copy, Share,
// "Install n, one by one", and its add-ons as numbered rows (note, Install, remove). Data: the extension's
// collections (@h0/core/marketPresets, marketSocial). Styles: social.css.

import type { ProviderId } from '@h0/core/market';
import { type CategoryId, httpsOnly } from '@h0/core/marketCatalog';
import { getInstalled } from '@h0/core/marketEngine';
import { type Collection, deleteCollection, getCollection, saveCollection } from '@h0/core/marketPresets';
import { removeFromCollection } from '@h0/core/marketSocial';
import { ConfirmDialog, EmptyState, Icon, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { hueFor, Px } from './CreatorPage';
import { itemRouteId, MarketImage } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { useMarketCopy } from './i18n';
import { TYPE } from './MarketShell';
import { collectionsKey, useAllCollections, useWatches } from './social';
import { useMarketTarget } from './target';
import { WatchingList } from './Watching';
import './social.css';

type CItem = NonNullable<Collection['items']>[number];
const PROVIDERS: string[] = ['modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher'];

/** An add-on's icon, or the prototype's pixel face in its hue. */
export function AddonIcon({
  title,
  url,
  size,
  r,
}: {
  title: string;
  url?: string | null;
  size: number;
  r: number;
}) {
  const img = httpsOnly(url);
  return img ? (
    <MarketImage
      src={img}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      style={{ borderRadius: r }}
      fallback={<Px name={title} hue={hueFor(title)} size={size} r={r} />}
    />
  ) : (
    <Px name={title} hue={hueFor(title)} size={size} r={r} />
  );
}

/** Where an add-on's page is, if it has one. */
export function addonLink(provider: string, id: string, category: string) {
  if (provider === 'local') return { to: '/market/presets/$slug' as const, params: { slug: id } };
  return {
    to: '/market/$provider/$id' as const,
    params: { provider, id: itemRouteId(provider, id) },
    search: { category } as never,
  };
}

/** The prototype's link glyph (not in the design system's icon set). */
function LinkGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

const collQuery = (id: string) => ({
  queryKey: [...collectionsKey, 'one', id],
  queryFn: () => getCollection(id),
  staleTime: 60_000,
  retry: false,
});

export function CollectionsPage() {
  const copy = useMarketCopy();
  const search = useSearch({ strict: false }) as { tab?: string };
  const navigate = useNavigate();
  const watches = useWatches();
  const tab: 'collections' | 'watching' = search.tab === 'watching' ? 'watching' : 'collections';
  const all = useAllCollections();
  // the list has no items: read the first cards' items for their mosaics (a collection's page reads the same)
  const full = useQueries({
    queries: tab === 'collections' ? all.list.slice(0, 12).map((c) => collQuery(c.id)) : [],
  });
  const watchCount = watches.data?.length ?? 0;

  return (
    <div className="scr mkf mf-socp">
      <div className="mf-sec mf-soc-head">
        <div>
          <h1>{tab === 'watching' ? copy('Watching', 'במעקב') : copy('Collections', 'אוספים')}</h1>
          <p>
            {tab === 'watching'
              ? 'You get a bell when these release a new version'
              : 'Sets of add-ons you can share and install in one go'}
          </p>
        </div>
        {
          <div className="mf-seg" role="tablist" aria-label="Saved marketplace items">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'collections'}
              onClick={() => void navigate({ to: '/market/collections', search: {} as never, replace: true })}
            >
              {copy('Collections', 'אוספים')}
              {all.list.length ? <small className="mf-tabc num">{all.list.length}</small> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'watching'}
              onClick={() =>
                void navigate({
                  to: '/market/collections',
                  search: { tab: 'watching' } as never,
                  replace: true,
                })
              }
            >
              {copy('Watching', 'במעקב')}
              {watchCount ? <small className="mf-tabc num">{watchCount}</small> : null}
            </button>
          </div>
        }
      </div>
      {tab === 'watching' ? (
        <WatchingList />
      ) : all.pending ? (
        <Skeleton w="100%" h={220} />
      ) : all.list.length === 0 && all.error ? (
        <div className="mf-empty">{(all.error as Error).message}</div>
      ) : (
        <div className="mf-cols3">
          {all.list.map((c, n) => (
            <CollCard key={c.id} c={full[n]?.data ?? c} />
          ))}
          <NewCard />
        </div>
      )}
    </div>
  );
}

function Mosaic({ c, n, size, r }: { c: Collection; n: number; size: number; r: number }) {
  const items = c.items?.length
    ? c.items.slice(0, n).map((x) => ({
        key: `${x.provider}:${x.project_id}`,
        title: x.title || x.project_id,
        url: x.icon_url,
      }))
    : Array.from({ length: Math.min(c.items_count, n) }, (_, k) => ({
        key: String(k),
        title: `${c.name}${k}`,
        url: null,
      }));
  return (
    <div className="mf-mos" aria-hidden="true">
      {items.map((x) => (
        <AddonIcon key={x.key} title={x.title} url={x.url} size={size} r={r} />
      ))}
    </div>
  );
}

function CollCard({ c }: { c: Collection }) {
  return (
    <Link className="mf-coll" to="/market/collections/$id" params={{ id: c.id }}>
      <Mosaic c={c} n={8} size={40} r={9} />
      <div>
        <h2 dir="auto">{c.name}</h2>
        {c.description ? <p>{c.description}</p> : null}
      </div>
      <div className="cfoot">
        <span>
          {c.items_count} add-on{c.items_count === 1 ? '' : 's'} · by {c.mine ? 'you' : c.owner_name}
        </span>
        {c.mine ? <span className="mf-chip vio">Yours</span> : null}
      </div>
    </Link>
  );
}

/** The dashed card: name a new, empty collection here (Save on any add-on fills it). */
function NewCard() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const c = await saveCollection(null, { name: name.trim(), description: '', public: false, items: [] });
      toast({ title: `Created ${c.name}`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: collectionsKey });
      void navigate({ to: '/market/collections/$id', params: { id: c.id } });
    } catch (e) {
      toast({ title: 'Couldn’t create the collection', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (naming)
    return (
      <div className="mf-coll new">
        <Icon name="plus" size={24} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            // biome-ignore lint/a11y/noAutofocus: the field appears because you asked for it
            autoFocus
            aria-label="Collection name"
            placeholder="Name it"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setNaming(false)}
          />
          <button type="submit" className="mf-btn sm" disabled={busy || !name.trim()}>
            Create
          </button>
        </form>
        <small>Select add-ons in Browse and press Save, or use Save on any page</small>
      </div>
    );
  return (
    <button type="button" className="mf-coll new" onClick={() => setNaming(true)}>
      <Icon name="plus" size={24} />
      <b>New collection</b>
      <small>Select add-ons in Browse and press Save, or use Save on any page</small>
    </button>
  );
}

export function CollectionPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery(collQuery(id));
  const t = useMarketTarget();
  const target = t.target;
  const installed = useQuery({
    queryKey: ['server', target?.server, 'content', 'market-installed', target?.instance ?? null],
    queryFn: () => getInstalled(target?.server ?? '', target?.instance ?? null),
    enabled: !!target,
    staleTime: 60_000,
    retry: false,
  });
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [queue, setQueue] = useState<InstallItem[]>([]);
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  if (q.isPending)
    return (
      <div className="scr mkf mf-socp">
        <Skeleton w="100%" h={300} />
      </div>
    );
  const c = q.data;
  if (!c)
    return (
      <div className="scr mkf mf-socp">
        <Link className="mf-back" to="/market/collections">
          <Icon name="arrl" size={14} />
          All collections
        </Link>
        <EmptyState icon="store" title="This collection couldn’t be loaded">
          {q.error ? (q.error as Error).message : 'It may be private or deleted.'}
        </EmptyState>
      </div>
    );
  const items = c.items ?? [];
  const has = (x: CItem) =>
    (installed.data?.items ?? []).some((i) => i.provider === x.provider && i.project_id === x.project_id);
  const toItem = (x: CItem): InstallItem | null =>
    PROVIDERS.includes(x.provider) && x.category !== 'modpack'
      ? {
          provider: x.provider as ProviderId,
          project_id: x.project_id,
          title: x.title || x.project_id,
          category: x.category,
          icon: x.icon_url ?? null,
        }
      : null;
  const can = target ? items.filter((x) => !has(x) && toItem(x)) : [];
  const refresh = () => qc.invalidateQueries({ queryKey: collectionsKey });
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: 'Link copied', tone: 'ok' });
    } catch {
      toast({ title: 'Couldn’t copy the link', description: window.location.href, tone: 'error' });
    }
  };
  const copy = async () => {
    setBusy(true);
    try {
      const list = items.map((x) => ({ ...x }));
      const n = await saveCollection(null, {
        name: `${c.name} (copy)`.slice(0, 80),
        description: c.description,
        public: false,
        items: list,
      });
      toast({ title: `Copied to ${n.name}`, tone: 'ok' });
      await refresh();
      void navigate({ to: '/market/collections/$id', params: { id: n.id } });
    } catch (e) {
      toast({ title: 'Couldn’t copy it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (x: CItem) => {
    try {
      const n = await removeFromCollection(c.id, x.provider as never, x.project_id);
      qc.setQueryData(collQuery(c.id).queryKey, n);
      await refresh();
    } catch (e) {
      toast({ title: 'Couldn’t remove it', description: (e as Error).message, tone: 'error' });
    }
  };
  // one install dialog at a time: closing it opens the next one in the queue
  const next = (rest: InstallItem[]) => {
    setInstall(rest[0] ?? null);
    setQueue(rest.slice(1));
  };
  const installAll = () => next(can.map(toItem).filter((x): x is InstallItem => !!x));
  return (
    <div className="scr mkf mf-socp">
      <Link className="mf-back" to="/market/collections">
        <Icon name="arrl" size={14} />
        All collections
      </Link>
      <div className="mf-chead">
        <Mosaic c={c} n={9} size={40} r={8} />
        <div className="chd">
          <span className="mf-eyebrow">Collection · by {c.mine ? 'you' : c.owner_name}</span>
          <h1 dir="auto">{c.name}</h1>
          {c.description ? <p>{c.description}</p> : null}
        </div>
        <div className="acts">
          {c.mine ? (
            <button type="button" className="mf-btn" onClick={() => setDel(true)}>
              <Icon name="trash" size={14} />
              Delete
            </button>
          ) : (
            <button
              type="button"
              className="mf-btn"
              disabled={busy || !items.length}
              onClick={() => void copy()}
            >
              <Icon name="copy" size={14} />
              Make a copy
            </button>
          )}
          <button type="button" className="mf-btn" onClick={() => void share()}>
            <LinkGlyph />
            Share
          </button>
          <button
            type="button"
            className="mf-btn pri"
            disabled={!can.length}
            title={target ? 'Opens the install for each one in turn' : 'Pick a server in the bar first'}
            onClick={installAll}
          >
            <Icon name="download" size={14} />
            {can.length > 1 ? `Install ${can.length}, one by one` : `Install ${can.length}`}
          </button>
        </div>
      </div>
      {items.length ? (
        items.map((x, n) => {
          const title = x.title || x.project_id;
          const link = addonLink(x.provider, x.project_id, x.category);
          const it = toItem(x);
          const inHere = has(x);
          return (
            <div key={`${x.provider}:${x.project_id}`} className="mf-crow">
              <span className="cn">{String(n + 1).padStart(2, '0')}</span>
              <span className="cic">
                <AddonIcon title={title} url={x.icon_url} size={40} r={10} />
              </span>
              {link ? (
                <Link className="cw" {...link}>
                  <b>{title}</b>{' '}
                  <span className="mf-chip ckind">{TYPE[x.category as CategoryId] ?? 'Preset'}</span>
                  {x.note ? <span className="cnote">“{x.note}”</span> : null}
                </Link>
              ) : (
                <span className="cw">
                  <b>{title}</b>{' '}
                  <span className="mf-chip ckind">{TYPE[x.category as CategoryId] ?? 'Preset'}</span>
                  {x.note ? <span className="cnote">“{x.note}”</span> : null}
                </span>
              )}
              <span />
              <span className="cgt">
                {inHere ? (
                  <span className="mf-btn xs ok">
                    <Icon name="check" size={12} />
                    Installed
                  </span>
                ) : it && target ? (
                  <button
                    type="button"
                    className="mf-btn xs"
                    aria-label={`Install ${title}`}
                    onClick={() => setInstall(it)}
                  >
                    <Icon name="plus" size={12} />
                    Install
                  </button>
                ) : link ? (
                  <Link className="mf-btn xs" {...link} aria-label={`View ${title}`}>
                    View
                  </Link>
                ) : null}
                {c.mine ? (
                  <button
                    type="button"
                    className="mf-btn xs icon ghost"
                    aria-label={`Remove ${title}`}
                    onClick={() => void remove(x)}
                  >
                    <Icon name="x" size={13} />
                  </button>
                ) : null}
              </span>
            </div>
          );
        })
      ) : (
        <div className="mf-empty">Empty. Select add-ons in Browse and press Save.</div>
      )}
      <InstallDialog item={install} onClose={() => next(queue)} />
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        title="Delete collection"
        description={`${c.name} and its list go away. The add-ons stay where they are installed.`}
        tone="bad"
        confirmLabel="Delete collection"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await deleteCollection(c.id);
            toast({ title: `Deleted ${c.name}`, tone: 'ok' });
            await refresh();
            void navigate({ to: '/market/collections' });
          } catch (e) {
            toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
          } finally {
            setBusy(false);
            setDel(false);
          }
        }}
      />
    </div>
  );
}

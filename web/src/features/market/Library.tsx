// Marketplace › My library (`/market/library`): everything installed across your servers from the marketplace,
// with waiting updates and security flags, plus your marketplace activity history.
// Extension routes [Verified: routes/library.rs]: GET …/market/library, …/library/history. Styled to the Console + Storefront `.mkf` aesthetic (library.css).

import {
  getLibrary,
  getLibraryHistory,
  httpsOnly,
  type LibraryEvent,
  type LibraryItem,
} from '@h0/core/marketCatalog';
import { PLATFORM } from '@h0/core/marketFuse';
import { ago } from '@h0/core/time';
import { EmptyState, Icon, Skeleton } from '@h0/ds';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
import { useServers } from '@/api/queries';
import { ItemIcon, KIND_LOOK } from './Fused';
import { useMarketCopy } from './i18n';
import './library.css';

type Tab = 'installed' | 'history';
type InstalledFilter = 'all' | 'updates' | 'flagged';

const LINKABLE_PROVIDERS = new Set(['modrinth', 'hangar', 'curseforge', 'spigot', 'ftb', 'atlauncher']);

const KIND: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
  modpack: 'Modpack',
  world: 'World',
};

const ACTION: Record<string, string> = {
  install: 'Installed',
  update: 'Updated',
  remove: 'Removed',
  rollback: 'Rolled back',
  preset: 'Applied a preset',
  preset_create: 'Made a preset',
};

function eventText(e: LibraryEvent): string {
  const verb = ACTION[e.subject?.kind ?? e.action] ?? ACTION[e.action] ?? e.action.replace(/_/g, ' ');
  const items = (e.subject?.items ?? []).map((i) => i.title || i.project || i.id).filter(Boolean);
  return items.length
    ? `${verb} ${items.slice(0, 3).join(', ')}${items.length > 3 ? ` +${items.length - 3}` : ''}`
    : verb;
}

export function LibraryPage() {
  const copy = useMarketCopy();
  const [tab, setTab] = useState<Tab>('installed');
  const [filter, setFilter] = useState<InstalledFilter>('all');
  const [find, setFind] = useState('');
  const [serverFilter, setServerFilter] = useState('');

  const servers = useServers('', false);
  const nameOf = useCallback(
    (uuid?: string | null) => servers.data?.find((s) => s.uuid === uuid || s.uuid_short === uuid)?.name,
    [servers.data],
  );
  const shortOf = (uuid?: string | null) =>
    servers.data?.find((s) => s.uuid === uuid || s.uuid_short === uuid)?.uuid_short;

  const lib = useQuery({ queryKey: ['market', 'library'], queryFn: () => getLibrary(), retry: false });
  const hist = useInfiniteQuery({
    queryKey: ['market', 'library', 'history'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) => getLibraryHistory(pageParam, signal),
    getNextPageParam: (page) => (page?.length === 50 ? page.at(-1)?.id : undefined),
    enabled: tab === 'history',
    retry: false,
  });
  const history = hist.data?.pages.flatMap((page) => page ?? []) ?? [];

  const items = lib.data ?? [];
  const updates = items.filter((i) => i.update).length;
  const flagged = items.filter((i) => i.flag).length;

  const serverChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of items) {
      if (!map.has(i.server)) map.set(i.server, i.server_name ?? nameOf(i.server) ?? 'Server');
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items, nameOf]);

  // One card per project, listing every server it's installed on
  const allRows = useMemo(() => {
    const byProject = new Map<string, LibraryItem[]>();
    for (const i of items) {
      const k = `${i.provider}:${i.project_id || i.path}`;
      byProject.set(k, [...(byProject.get(k) ?? []), i]);
    }
    return [...byProject.values()].sort(
      (a, b) =>
        Number(!!b.some((x) => x.flag)) - Number(!!a.some((x) => x.flag)) ||
        Number(!!b.some((x) => x.update)) - Number(!!a.some((x) => x.update)) ||
        (a[0]?.title ?? '').localeCompare(b[0]?.title ?? ''),
    );
  }, [items]);

  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    return allRows
      .map((g) =>
        g.filter(
          (x) =>
            (!serverFilter || x.server === serverFilter) &&
            (filter !== 'updates' || x.update) &&
            (filter !== 'flagged' || x.flag),
        ),
      )
      .filter((g) => {
        if (!g.length) return false;
        if (q) {
          const hay = g
            .map(
              (x) =>
                `${x.title ?? ''} ${x.path} ${x.server_name ?? nameOf(x.server) ?? ''} ${x.instance ?? ''}`,
            )
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [allRows, filter, serverFilter, find, nameOf]);

  const serverCount = serverChoices.length;

  return (
    <div className="scr mkf mf-lib">
      <div className="mf-lib-head">
        <div>
          <h1>{copy('My library', 'הספרייה שלי')}</h1>
          <p>
            {lib.data
              ? `${allRows.length} ${allRows.length === 1 ? 'add-on' : 'add-ons'} across ${serverCount} ${serverCount === 1 ? 'server' : 'servers'}${updates ? ` · ${updates} ${updates === 1 ? 'update' : 'updates'} ready` : ''}${flagged ? ` · ${flagged} flagged` : ''}`
              : 'Everything installed from the marketplace across your servers'}
          </p>
        </div>
        <Link className="mf-btn" to="/market">
          <Icon name="store" size={14} />
          {copy('Browse marketplace', 'עיון בחנות')}
        </Link>
      </div>

      <div className="mf-lib-kpis" role="group" aria-label="Library overview">
        <button
          type="button"
          className="mf-lkpi"
          aria-pressed={tab === 'installed' && filter === 'all'}
          onClick={() => {
            setTab('installed');
            setFilter('all');
          }}
        >
          <div className="mf-lkpi-top">
            <span className="mf-lkpi-lbl">{copy('Installed', 'מותקן')}</span>
            <span className="mf-lkpi-ico">
              <Icon name="plug" size={14} />
            </span>
          </div>
          <b className="mf-lkpi-val">{allRows.length}</b>
          <span className="mf-lkpi-sub">
            Across {serverCount} {serverCount === 1 ? 'server' : 'servers'}
          </span>
        </button>

        <button
          type="button"
          className={`mf-lkpi tone-warn${updates ? ' has' : ''}`}
          aria-pressed={tab === 'installed' && filter === 'updates'}
          onClick={() => {
            setTab('installed');
            setFilter((cur) => (tab === 'installed' && cur === 'updates' ? 'all' : 'updates'));
          }}
        >
          <div className="mf-lkpi-top">
            <span className="mf-lkpi-lbl">{copy('Updates', 'עדכונים')}</span>
            <span className="mf-lkpi-ico">
              <Icon name="refresh" size={14} />
            </span>
          </div>
          <b className="mf-lkpi-val">{updates}</b>
          <span className="mf-lkpi-sub">
            {updates ? 'Newer versions available' : 'Everything up to date'}
          </span>
        </button>

        <button
          type="button"
          className={`mf-lkpi tone-bad${flagged ? ' has' : ''}`}
          aria-pressed={tab === 'installed' && filter === 'flagged'}
          onClick={() => {
            setTab('installed');
            setFilter((cur) => (tab === 'installed' && cur === 'flagged' ? 'all' : 'flagged'));
          }}
        >
          <div className="mf-lkpi-top">
            <span className="mf-lkpi-lbl">{copy('Security flags', 'התראות אבטחה')}</span>
            <span className="mf-lkpi-ico">
              <Icon name="shield" size={14} />
            </span>
          </div>
          <b className="mf-lkpi-val">{flagged}</b>
          <span className="mf-lkpi-sub">{flagged ? 'Needs attention' : 'No reported flags'}</span>
        </button>
      </div>

      <div className="mf-lib-bar">
        <div className="mf-lib-tabs" role="tablist" aria-label="Library">
          {(
            [
              ['installed', copy('Installed', 'מותקן'), allRows.length || undefined],
              ['history', copy('History', 'היסטוריה'), undefined],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="mf-lib-tab"
              onClick={() => setTab(id)}
            >
              {label}
              {count !== undefined ? <small>{count}</small> : null}
            </button>
          ))}
        </div>

        {tab === 'installed' && allRows.length > 0 ? (
          <div className="mf-lib-tools">
            <div className="mf-lib-pills" role="group" aria-label="Filter installed">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                All
              </button>
              <button type="button" aria-pressed={filter === 'updates'} onClick={() => setFilter('updates')}>
                Updates{updates ? ` (${updates})` : ''}
              </button>
              <button type="button" aria-pressed={filter === 'flagged'} onClick={() => setFilter('flagged')}>
                Flagged{flagged ? ` (${flagged})` : ''}
              </button>
            </div>
            {serverChoices.length > 1 ? (
              <select
                className="mf-lib-sel"
                aria-label="Filter by server"
                value={serverFilter}
                onChange={(e) => setServerFilter(e.target.value)}
              >
                <option value="">All servers</option>
                {serverChoices.map(([uuid, name]) => (
                  <option key={uuid} value={uuid}>
                    {name}
                  </option>
                ))}
              </select>
            ) : null}
            <div className="mf-lib-find">
              <Icon name="search" size={14} />
              <input
                placeholder="Filter library…"
                aria-label="Filter library"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </div>
          </div>
        ) : null}
      </div>

      {tab === 'installed' ? (
        lib.isPending ? (
          <Skeleton w="100%" h={180} />
        ) : lib.data === null ? (
          <EmptyState icon="store" title="Your library isn’t available">
            The H0rizon extension on this panel doesn’t serve it yet.
          </EmptyState>
        ) : lib.isError ? (
          <EmptyState
            icon="x"
            title={copy('Couldn’t load your library', 'טעינת הספרייה נכשלה')}
            actions={
              <button type="button" className="mf-btn" onClick={() => void lib.refetch()}>
                {copy('Retry', 'נסה שוב')}
              </button>
            }
          >
            {lib.error.message}
          </EmptyState>
        ) : !allRows.length ? (
          <EmptyState icon="store" title="Nothing installed from the marketplace yet">
            What you install from here shows up in your library, across all your servers.
          </EmptyState>
        ) : !rows.length ? (
          <EmptyState icon="search" title="Nothing matches these filters">
            Try clearing the filter or searching for a different add-on.
          </EmptyState>
        ) : (
          <div className="mf-lib-list">
            {rows.map((g) => {
              const i = g[0] as LibraryItem;
              const title = i.title || i.path?.split('/').pop() || 'Add-on';
              const icon = httpsOnly(i.icon_url);
              const upd = g.find((x) => x.update);
              const flag = g.find((x) => x.flag)?.flag;
              const canLink = LINKABLE_PROVIDERS.has(i.provider) && !!i.project_id;
              const firstShort = shortOf(i.server);

              return (
                <article
                  key={`${i.provider}:${i.project_id || i.path}`}
                  className={`mf-lib-card${flag ? ' is-flag' : upd ? ' is-upd' : ''}`}
                >
                  <span className="mf-lib-ico">
                    <ItemIcon title={title} url={icon} />
                  </span>
                  <div className="mf-lib-main">
                    <div className="mf-lib-top">
                      {canLink ? (
                        <Link
                          className="mf-lib-name"
                          to="/market/$provider/$id"
                          params={{ provider: i.provider, id: i.project_id }}
                          search={{ category: i.category } as never}
                        >
                          {title}
                        </Link>
                      ) : (
                        <span className="mf-lib-name">{title}</span>
                      )}
                      <span className={`mf-lib-ver${upd ? ' upd' : ''}`}>
                        {upd
                          ? `${upd.version_number} → ${upd.latest_version_number}`
                          : i.version_number || 'Installed'}
                      </span>
                      <span className="mf-chip">
                        <Icon name={KIND_LOOK[i.category]?.icon ?? 'plug'} size={12} />
                        {KIND[i.category] ?? 'Add-on'}
                      </span>
                      {PLATFORM[i.provider] ? <span className="mf-chip">{PLATFORM[i.provider]}</span> : null}
                    </div>
                    <div className="mf-lib-srvs">
                      {g.map((x) => {
                        const sShort = shortOf(x.server);
                        const label = `${x.server_name ?? nameOf(x.server) ?? 'a server'}${x.instance ? ` › ${x.instance}` : ''}`;
                        const k = `${x.server}:${x.instance ?? ''}:${x.path}`;
                        return sShort ? (
                          <Link
                            key={k}
                            className="mf-lib-srv"
                            to={x.instance ? '/servers/$id/instances' : '/servers/$id/content'}
                            params={{ id: sShort }}
                          >
                            <Icon name="box" size={12} />
                            {label} · {x.version_number || copy('Installed', 'מותקן')}
                          </Link>
                        ) : (
                          <span key={k} className="mf-lib-srv">
                            <Icon name="box" size={12} />
                            {label} · {x.version_number || copy('Installed', 'מותקן')}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mf-lib-acts">
                    {flag ? (
                      <span className="mf-lib-flag" title={flag.note || undefined}>
                        <Icon name="shield" size={12} />
                        {flag.level === 'malicious' ? 'Malicious' : 'Flagged'}
                      </span>
                    ) : upd ? (
                      <span className="mf-chip wn">Update ready</span>
                    ) : null}
                    {firstShort ? (
                      <Link
                        className="mf-btn sm"
                        to={i.instance ? '/servers/$id/instances' : '/servers/$id/content'}
                        params={{ id: firstShort }}
                        aria-label={`Open ${i.title ?? 'it'} on ${i.server_name ?? 'its server'}`}
                      >
                        Open
                      </Link>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : hist.isPending ? (
        <Skeleton w="100%" h={180} />
      ) : hist.isError && !history.length ? (
        <EmptyState
          icon="clock"
          title={copy('Couldn’t load history', 'טעינת ההיסטוריה נכשלה')}
          actions={
            <button type="button" className="mf-btn" onClick={() => void hist.refetch()}>
              {copy('Retry', 'נסה שוב')}
            </button>
          }
        >
          {hist.error.message}
        </EmptyState>
      ) : hist.data?.pages[0] === null ? (
        <EmptyState icon="clock" title={copy('History isn’t available', 'ההיסטוריה לא זמינה')} />
      ) : !history.length ? (
        <EmptyState icon="clock" title="No history yet">
          Installs, updates and removals you make from the marketplace are listed here.
        </EmptyState>
      ) : (
        <>
          <ol className="mf-lib-tl">
            {history.map((e) => {
              const tone =
                e.outcome === 'failed' ? 'bad' : e.outcome === 'ok' || e.outcome === 'done' ? 'ok' : '';
              return (
                <li key={e.id}>
                  <span className={`mf-tl-dot ${tone}`} aria-hidden="true" />
                  <div className="mf-tl-body">
                    <b>{eventText(e)}</b>
                    <div className="mf-tl-meta">
                      <span>
                        {nameOf(e.server_uuid) ?? (e.server_uuid ? 'A server' : 'Marketplace')}
                        {e.instance_slug ? ` › ${e.instance_slug}` : ''}
                      </span>
                      <span>·</span>
                      <span>{e.outcome}</span>
                    </div>
                  </div>
                  <time className="mf-tl-time" dateTime={e.at}>
                    {ago(e.at)}
                  </time>
                </li>
              );
            })}
          </ol>
          {hist.hasNextPage || hist.isFetchNextPageError ? (
            <button
              type="button"
              className="mf-btn"
              disabled={hist.isFetchingNextPage}
              onClick={() => void hist.fetchNextPage()}
            >
              {hist.isFetchingNextPage
                ? copy('Loading…', 'טוען…')
                : hist.isFetchNextPageError
                  ? copy('Retry older history', 'נסה שוב לטעון היסטוריה')
                  : copy('Load older history', 'טען היסטוריה ישנה יותר')}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

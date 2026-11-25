// Admin › All servers, "Focus" (owner, 2026-11-23; spec docs/superpowers/specs/2026-11-23-admin-all-servers-focus-design.md,
// D-039). Built on shadcn + ReUI under `.h0-shad`, outside the design system by owner decision. One sentence says the
// state of the fleet and filters by its phrases; the segmented bar under it has one segment per server; the toolbar
// (search, filters, group, sort) and the table follow; clicking a row opens the Focus sheet, a drawer over the page. Create
// server sits in the header; the pill at the bottom appears only while rows are selected (bulk actions). Data and actions: serverFleet.tsx,
// servers/data.ts (extension 1.4 routes, each optional).

import { canAdmin } from '@h0/core/permissions';
import { toast } from '@h0/ds';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { adminKey } from './api';
import { useFleet, useServerActions } from './serverFleet';
import { useFleetStatus, useSavedViews } from './servers/data';
import { FleetTable } from './servers/FleetTable';
import { FocusSheet } from './servers/FocusSheet';
import { applyQuery, EMPTY_QUERY, type ViewQuery, validateQuery } from './servers/fleetView';
import { PillBar } from './servers/PillBar';
import { nestProxies, useProxyLinks } from './servers/proxyLinks';
import { SegmentBar } from './servers/SegmentBar';
import { Sentence } from './servers/Sentence';
import { Toolbar } from './servers/Toolbar';
import { usePendingPower } from './servers/usePendingPower';
import { ViewsDialog } from './servers/ViewsDialog';
import { ViewsMenu } from './servers/ViewsMenu';
import { Button } from './ui-shad/button';

export { deleteServer, power, setSuspended } from './serverFleet';
export { adminKey };

type Search = { state?: string; create?: string; view?: string };

const same = (a: ViewQuery, b: ViewQuery) => JSON.stringify(a) === JSON.stringify(b);

/** The query a URL asks for: `view` (the whole query) wins, else `state` (Home's links), else nothing. */
function fromUrl(s: Search): ViewQuery {
  if (s.view) {
    try {
      const q = validateQuery(JSON.parse(s.view));
      if (q) return q;
    } catch {
      // a broken link shows everything
    }
  }
  return s.state ? { ...EMPTY_QUERY, states: s.state.split(',').filter(Boolean) } : EMPTY_QUERY;
}

export function ServerList() {
  const search = useSearch({ strict: false }) as Search;
  const nav = useNavigate();
  const [query, setQueryState] = useState<ViewQuery>(() => fromUrl(search));
  // the URL follows the query (replace, so Back leaves the page), so Copy link and reloads keep the filters
  const setQuery = (q: ViewQuery) => {
    setQueryState(q);
    void nav({
      to: '/manage/servers',
      search: {
        ...(search.create ? { create: '1' } : {}),
        ...(same(q, EMPTY_QUERY) ? {} : { view: JSON.stringify(q) }),
      },
      replace: true,
    } as never);
  };
  // a link to this page from elsewhere (Home's "2 need you") changes the URL under us
  const { view, state } = search;
  const urlQuery = useMemo(() => fromUrl({ view, state }), [view, state]);
  useEffect(() => {
    setQueryState((cur) => (same(cur, urlQuery) ? cur : urlQuery));
  }, [urlQuery]);

  // ?create=1 (from Home, the rail or File › New server…) opens the stepper; closing it drops the parameter
  const [creatingHere, setCreatingHere] = useState(false);
  const creating = creatingHere || search.create === '1';
  const setCreating = (o: boolean) => {
    setCreatingHere(o);
    if (!o && search.create)
      void nav({ to: '/manage/servers', search: { ...search, create: undefined }, replace: true } as never);
  };

  const { q, rows } = useFleet();
  const pending = usePendingPower(rows);
  const a = useServerActions(creating, setCreating, pending.run);
  const status = useFleetStatus();
  const views = useSavedViews();
  const links = useProxyLinks(rows, status);
  // a proxy's servers sit right under it (owner, 2026-11-25)
  const list = useMemo(() => nestProxies(applyQuery(rows, query), links), [rows, query, links]);

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const picked = rows.filter((r) => sel.has(r.s.uuid)).map((r) => r.s);
  const clear = () => setSel(new Set());
  const liveIds = useMemo(() => new Set(rows.filter((r) => r.live).map((r) => r.s.uuid)), [rows]);
  const sheetRows = list;
  const sheetOpen = !!openId && sheetRows.some((r) => r.s.uuid === openId);
  // no servers at all: only the AdminStates empty card (its own Create server), no sentence or toolbar
  const none = q.isSuccess && rows.length === 0;

  // keep only selected servers the list still shows (deleted, or hidden by a new filter), so a bulk action never
  // reaches a server the admin can't see
  useEffect(() => {
    if (!sel.size) return;
    const have = new Set(list.map((r) => r.s.uuid));
    if ([...sel].some((id) => !have.has(id))) setSel(new Set([...sel].filter((id) => have.has(id))));
  }, [list, sel]);

  // `/` focuses search; Esc clears the selection unless a dialog, menu or the sheet takes it
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest('input,textarea,select,[contenteditable=true]');
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (
        e.key === 'Escape' &&
        sel.size &&
        !openId &&
        !document.querySelector('[role=dialog],[role=menu],[role=listbox],[data-slot=hover-card-content]')
      )
        setSel(new Set());
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [sel.size, openId]);

  const saveView = async (name: string, shared: boolean) => {
    try {
      await views.create(name, query, shared);
      toast({ title: `Saved “${name}”`, tone: 'ok' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      throw e;
    }
  };
  return (
    <div className="h0-shad h0-fleet adm2 flex min-h-full flex-col">
      <nav className="crumb max-sm:hidden" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/servers">
          Servers
        </Link>
        <span aria-hidden className="opacity-50">
          /
        </span>
        <span>All servers</span>
      </nav>
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="h0-serif mr-auto text-[30px] leading-[1.15]">Servers</h2>
          {canAdmin('servers.create') && !none ? (
            <Button
              size="sm"
              className="h-8 active:scale-[0.97] motion-reduce:active:scale-100"
              onClick={() => setCreating(true)}
            >
              <Plus aria-hidden />
              Create server
            </Button>
          ) : null}
        </div>
        {q.isPending ? (
          <div role="status" aria-busy="true" aria-label="Loading servers" className="flex flex-col gap-3">
            <div className="h-6 w-[min(560px,90%)] animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-2 w-full animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
          </div>
        ) : q.isError ? (
          <p role="alert" className="text-[15px] text-destructive">
            The servers didn’t load: {(q.error as Error).message}
          </p>
        ) : none ? null : (
          <>
            <Sentence rows={rows} query={query} onQuery={setQuery} />
            {list.length ? <SegmentBar rows={list} selected={openId} onOpen={setOpenId} /> : null}
          </>
        )}
      </header>

      {q.isSuccess ? (
        <>
          {none ? null : (
            <Toolbar
              ref={searchRef}
              rows={rows}
              query={query}
              onQuery={setQuery}
              extra={
                views.available ? (
                  <ViewsMenu
                    views={views.views}
                    onApply={(v) => setQuery(v.query)}
                    onManage={() => setManaging(true)}
                  />
                ) : null
              }
            />
          )}
          <FleetTable
            rows={list}
            fleet={rows}
            fleetSize={rows.length}
            query={query}
            onQuery={setQuery}
            selected={sel}
            onSelect={setSel}
            openId={sheetOpen ? openId : null}
            onOpen={(id) => setOpenId(id === openId ? null : id)}
            status={status}
            actions={a}
            pending={pending.pending}
            onCreate={() => setCreating(true)}
            links={links}
          />
          {/* the Focus sheet: a drawer over the page */}
          <FocusSheet
            rows={sheetRows}
            openId={openId}
            onOpenId={setOpenId}
            status={status}
            actions={a}
            pending={pending.pending}
            links={links}
          />
          <PillBar selected={picked} onClear={clear} actions={a} live={liveIds} />
        </>
      ) : q.isPending ? (
        <div className="mt-4 flex flex-col gap-2" aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder rows
              key={i}
              className="h-11 animate-pulse rounded-md bg-muted/60 motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : null}
      {a.dialogs}
      {views.available ? (
        <ViewsDialog
          open={managing}
          onOpenChange={setManaging}
          views={views.views}
          rename={views.rename}
          share={views.share}
          remove={views.remove}
          create={views.create}
          onSaveCurrent={saveView}
        />
      ) : null}
    </div>
  );
}

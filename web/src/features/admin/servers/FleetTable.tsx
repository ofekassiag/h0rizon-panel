// Admin › All servers, the table (owner 2026-11-23: "Yes, restyle it"): today's columns and behaviour — select,
// groups that fold, the row menu, the pager — restyled into the Focus look, plus the server's logo, players,
// software with its jar icon, Update and Instances badges, the owner hover card, a right-click menu, instant power
// feedback and empty states written as sentences. Owner and Address hide while the sheet is open.
import type { AdminServer } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import { Link } from '@tanstack/react-router';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Ellipsis,
  Plus,
  SearchX,
  Server as ServerIcon,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useMcTypes } from '@/features/instances/mcjarsQueries';
import { address, memText, type Row, type useServerActions } from '../serverFleet';
import { Badge } from '../ui-shad/badge';
import { Button } from '../ui-shad/button';
import { Checkbox } from '../ui-shad/checkbox';
import { cn } from '../ui-shad/cn';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '../ui-shad/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../ui-shad/empty';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui-shad/select';
import { SoftwareBadge, StatusBadge } from './badges';
import { CopyAddress } from './CopyAddress';
import { type FleetStatus, useServerSoftware } from './data';
import { EMPTY_QUERY, emptySentence, groupKey, groupRows, type ViewQuery } from './fleetView';
import { jarIcon, MenuItems, OwnerCard, ServerLogo, softwareLabel } from './parts';
import { parentsOf } from './proxyLinks';
import { UpdateButton } from './UpdateButton';
import { useMedia } from './useMedia';

import { type PendingPower, useChangedRows } from './usePendingPower';

const NO_LINKS = new Map<string, string[]>();
const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

type Actions = ReturnType<typeof useServerActions>;
export const PAGE_SIZES = [10, 25, 50, 100];
/** Software and instances are looked up for at most this many rows per page (one files call each). */
const DEEP_ROWS = 10;

function ContextLabel({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <div className={cn('px-2 py-1.5 text-muted-foreground text-xs', className)}>{children}</div>;
}

export function FleetTable({
  rows,
  fleet,
  fleetSize,
  query,
  onQuery,
  selected,
  onSelect,
  openId,
  onOpen,
  status,
  actions,
  pending,
  onCreate,
  links = NO_LINKS,
}: {
  /** proxy uuid → the servers it lists (useProxyLinks); those rows are drawn under their proxy */
  links?: Map<string, string[]>;
  /** the filtered, sorted rows (applyQuery) */
  rows: Row[];
  /** every row (for owner counts) */
  fleet: Row[];
  fleetSize: number;
  query: ViewQuery;
  onQuery: (q: ViewQuery) => void;
  selected: Set<string>;
  onSelect: (next: Set<string>) => void;
  openId: string | null;
  onOpen: (uuid: string) => void;
  status: Map<string, FleetStatus>;
  actions: Actions;
  pending: PendingPower;
  onCreate: () => void;
}) {
  const [per, setPer] = useState(25);
  const [page, setPage] = useState(0);
  const [shut, setShut] = useState<Set<string>>(new Set());
  const types = useMcTypes(rows.length > 0).data;
  const changed = useChangedRows(fleet);
  const owned = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of fleet) m.set(r.s.owner.uuid, (m.get(r.s.owner.uuid) ?? 0) + 1);
    return m;
  }, [fleet]);

  const pages = Math.max(1, Math.ceil(rows.length / per));
  const pg = Math.min(page, pages - 1);
  useEffect(() => setPage((p) => Math.min(p, pages - 1)), [pages]);
  // the sheet's ↑/↓ walk the whole filtered list: turn to the open server's page and unfold its group
  useEffect(() => {
    if (!openId) return;
    const i = rows.findIndex((r) => r.s.uuid === openId);
    if (i < 0) return;
    setPage(Math.floor(i / per));
    const r = rows[i];
    if (r && query.group !== 'none') {
      const k = groupKey(r, query.group);
      setShut((sh) => {
        if (!sh.has(k)) return sh;
        const n = new Set(sh);
        n.delete(k);
        return n;
      });
    }
  }, [openId, rows, per, query.group]);
  const slice = rows.slice(pg * per, pg * per + per);
  const groups = groupRows(slice, query.group);
  const deep = new Set(
    slice
      .filter((r) => r.live)
      .slice(0, DEEP_ROWS)
      .map((r) => r.s.uuid),
  );

  const toggle = (ids: string[], on: boolean) => {
    const n = new Set(selected);
    for (const id of ids) on ? n.add(id) : n.delete(id);
    onSelect(n);
  };
  const pageIds = slice.map((r) => r.s.uuid);
  const allOn = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOn = pageIds.some((id) => selected.has(id));
  // phones keep name, status and actions; Owner and Address need 1280 px (the Focus sheet is a drawer over the page,
  // so it takes no columns)
  const phone = useMedia('(max-width: 639px)');
  const wide = useMedia('(min-width: 1280px)') || !hasMatchMedia();
  const players = !phone;
  const cols = (wide ? 9 : 7) - (phone ? 3 : 0);

  // shadcn Empty (owner, 2026-11-25): no surface of its own, centred in the page under the title
  if (!rows.length) {
    const none = fleetSize === 0;
    return (
      <Empty className="min-h-[min(52vh,420px)]" data-testid="fleet-empty">
        <EmptyHeader>
          <EmptyMedia variant="icon">{none ? <ServerIcon /> : <SearchX />}</EmptyMedia>
          <EmptyTitle>{none ? 'No servers yet' : 'No results for these filters'}</EmptyTitle>
          <EmptyDescription>
            {none
              ? 'Create the first one: pick its game, owner and node, and it installs right away.'
              : emptySentence(query)}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {none ? (
            canAdmin('servers.create') ? (
              <Button onClick={onCreate}>
                <Plus aria-hidden /> Create server
              </Button>
            ) : null
          ) : (
            <Button
              variant="outline"
              onClick={() => onQuery({ ...EMPTY_QUERY, group: query.group, sort: query.sort })}
            >
              Clear filters
            </Button>
          )}
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col">
      <table className="w-full table-fixed border-collapse text-[12.5px]">
        <colgroup>
          <col className="w-9" />
          <col />
          <col className="w-[132px]" />
          {phone ? null : <col className="w-[200px]" />}
          {players ? <col className="w-[84px]" /> : null}
          {wide ? <col className="w-[150px]" /> : null}
          {wide ? <col className="w-[150px]" /> : null}
          {phone ? null : <col className="w-[160px]" />}
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="px-2 py-2 font-normal">
              <Checkbox
                aria-label="Select all"
                checked={allOn ? true : someOn ? 'indeterminate' : false}
                onCheckedChange={(c) => toggle(pageIds, c === true)}
              />
            </th>
            <th className="px-2 py-2 font-normal">Server</th>
            <th className="px-2 py-2 font-normal">Status</th>
            {phone ? null : <th className="px-2 py-2 font-normal">Software</th>}
            {players ? <th className="px-2 py-2 font-normal">Players</th> : null}
            {wide ? <th className="px-2 py-2 font-normal">Owner</th> : null}
            {wide ? <th className="px-2 py-2 font-normal">Address</th> : null}
            {phone ? null : <th className="px-2 py-2 font-normal">Memory</th>}
            <th className="px-2 py-2 font-normal">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const folded = shut.has(g.key);
            const ids = g.rows.map((r) => r.s.uuid);
            // indented only when its proxy is drawn in the same group
            const parent = parentsOf(links, new Set(ids));
            return (
              <Fragment key={g.key || 'all'}>
                {query.group !== 'none' ? (
                  <tr className="border-b">
                    <td className="px-2 pt-4 pb-1.5">
                      <Checkbox
                        aria-label={`Select ${g.label}`}
                        checked={ids.every((id) => selected.has(id))}
                        onCheckedChange={(c) => toggle(ids, c === true)}
                      />
                    </td>
                    <td colSpan={cols - 1} className="px-2 pt-4 pb-1.5">
                      <button
                        type="button"
                        aria-expanded={!folded}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground uppercase tracking-[.06em] hover:text-foreground"
                        onClick={() => {
                          const n = new Set(shut);
                          folded ? n.delete(g.key) : n.add(g.key);
                          setShut(n);
                        }}
                      >
                        <ChevronDown
                          aria-hidden
                          className={cn('size-3.5 transition-transform', folded && '-rotate-90')}
                        />
                        {g.label} · {g.rows.length}
                      </button>
                    </td>
                  </tr>
                ) : null}
                {folded
                  ? null
                  : g.rows.map((r) => (
                      <FleetRow
                        key={r.s.uuid}
                        r={r}
                        wide={wide}
                        phone={phone}
                        showPlayers={players}
                        deep={deep.has(r.s.uuid)}
                        open={openId === r.s.uuid}
                        selected={selected.has(r.s.uuid)}
                        flash={changed.has(r.s.uuid)}
                        status={status.get(r.s.uuid)}
                        types={types}
                        owned={owned.get(r.s.owner.uuid) ?? 0}
                        pending={pending.get(r.s.uuid)}
                        actions={actions}
                        onSelect={(on) => toggle([r.s.uuid], on)}
                        onOpen={() => onOpen(r.s.uuid)}
                        proxy={parent.get(r.s.uuid)}
                        behind={links.get(r.s.uuid)?.length ?? 0}
                        lastChild={(() => {
                          const p = parent.get(r.s.uuid);
                          if (!p) return false;
                          const sib = g.rows.filter((x) => parent.get(x.s.uuid) === p);
                          return sib[sib.length - 1]?.s.uuid === r.s.uuid;
                        })()}
                      />
                    ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <Pager
        total={rows.length}
        per={per}
        page={pg}
        pages={pages}
        onPer={(n) => {
          setPer(n);
          setPage(0);
        }}
        onPage={setPage}
      />
    </div>
  );
}

function FleetRow({
  r,
  wide,
  phone,
  showPlayers,
  deep,
  open,
  selected,
  flash,
  status,
  types,
  owned,
  pending,
  actions,
  onSelect,
  onOpen,
  proxy,
  behind = 0,
  lastChild = false,
}: {
  r: Row;
  wide: boolean;
  phone: boolean;
  showPlayers: boolean;
  deep: boolean;
  open: boolean;
  selected: boolean;
  flash: boolean;
  status: FleetStatus | undefined;
  types: Parameters<typeof jarIcon>[1];
  owned: number;
  pending: PendingPower extends Map<string, infer P> ? P | undefined : never;
  actions: Actions;
  onSelect: (on: boolean) => void;
  onOpen: () => void;
  /** the proxy this server is drawn under */
  proxy?: string;
  /** how many servers this proxy lists (0: not a proxy with links) */
  behind?: number;
  /** the last server under its proxy (the tree line stops here) */
  lastChild?: boolean;
}) {
  const s = r.s;
  const sw = useServerSoftware(s.uuid_short, (s as AdminServer & { startup?: string }).startup, deep);
  const label = sw.label ?? softwareLabel(s, status);
  const players =
    status?.reachable && status.players_online != null
      ? `${status.players_online} / ${status.players_max ?? '?'}`
      : '—';
  const entries = actions.menu(s);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <tr
          tabIndex={0}
          aria-selected={open}
          data-flash={flash || undefined}
          className={cn(
            'group cursor-pointer border-b outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/50',
            open && 'bg-accent/70 shadow-[inset_2px_0_0_var(--foreground)] hover:bg-accent/70',
            selected && !open && 'bg-accent/30',
            'data-[flash]:animate-[h0-flash_.6s_ease-out] motion-reduce:data-[flash]:animate-none',
          )}
          onClick={onOpen}
          onDoubleClick={() => actions.open(s)}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter') {
              // handled here, so the open sheet's own Enter (open its server) doesn't also fire
              e.preventDefault();
              actions.open(s);
            } else if (e.key === ' ') {
              e.preventDefault();
              onOpen();
            }
          }}
        >
          <td
            className="px-2 py-2"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Checkbox
              aria-label={`Select ${s.name}`}
              checked={selected}
              onCheckedChange={(c) => onSelect(c === true)}
            />
          </td>
          <td className={cn('relative px-2 py-2', proxy && 'pl-9')}>
            {proxy ? (
              // a tree line from the proxy above: down the left, then across to this server
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute top-0 left-[22px] w-3 border-muted-foreground/35 border-l',
                  lastChild ? 'h-1/2 rounded-bl-md border-b' : 'h-full',
                )}
              >
                {lastChild ? null : (
                  <span className="absolute top-1/2 left-0 w-3 border-muted-foreground/35 border-t" />
                )}
              </span>
            ) : null}
            <div className="flex min-w-0 items-center gap-2.5">
              <ServerLogo s={s} hasIcon={!!status?.has_icon} />
              <div className="min-w-0">
                <span
                  className="block truncate font-semibold leading-tight"
                  title={
                    behind ? `${s.name}: proxy for ${behind} ${behind === 1 ? 'server' : 'servers'}` : s.name
                  }
                >
                  {s.name}
                </span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                  {s.uuid_short} · {s.node.name}
                </span>
              </div>
            </div>
          </td>
          <td className="px-2 py-2">
            <StatusBadge row={r} pending={pending} />
          </td>
          {phone ? null : (
            <>
              <td className="px-2 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <SoftwareBadge label={label} icon={jarIcon(label, types)} />
                  {sw.next ? (
                    <UpdateButton s={s} next={sw.next} running={r.live} label={label}>
                      Update
                    </UpdateButton>
                  ) : null}
                  {sw.instances && sw.instances > 1 ? (
                    <Badge variant="outline" asChild>
                      <Link
                        to="/servers/$id/instances"
                        params={{ id: s.uuid_short }}
                        onClick={(e: React.MouseEvent) => e.stopPropagation()}
                      >
                        {sw.instances} instances
                      </Link>
                    </Badge>
                  ) : null}
                </div>
              </td>
              {showPlayers ? (
                <td
                  className={cn('px-2 py-2 tabular-nums', players === '—' && 'text-muted-foreground')}
                  data-col="players"
                >
                  {players}
                </td>
              ) : null}
            </>
          )}
          {wide ? (
            <td
              className="px-2 py-2"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <OwnerCard owner={s.owner} count={owned} />
            </td>
          ) : null}
          {wide ? (
            <td className="max-w-0 px-2 py-2">
              {s.allocation ? (
                <CopyAddress value={address(s)} />
              ) : (
                <span className="font-mono text-[12px]">—</span>
              )}
            </td>
          ) : null}
          {phone ? null : (
            <td className="px-2 py-2">
              <Meter r={r} />
            </td>
          )}
          <td
            className="px-1 py-2"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`More for ${s.name}`}>
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <MenuItems
                  entries={entries}
                  Item={DropdownMenuItem}
                  Label={DropdownMenuLabel}
                  Separator={DropdownMenuSeparator}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          </td>
        </tr>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <MenuItems
          entries={entries}
          Item={ContextMenuItem}
          Label={ContextLabel}
          Separator={ContextMenuSeparator}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function Meter({ r }: { r: Row }) {
  const tone = r.pct >= 95 ? 'bg-destructive' : r.pct >= 80 ? 'bg-warning' : 'bg-foreground/80';
  return (
    <div className="flex items-center gap-2">
      <span className="relative h-[3px] w-11 shrink-0 overflow-hidden rounded-full bg-muted">
        <span className={cn('absolute inset-y-0 left-0 rounded-full', tone)} style={{ width: `${r.pct}%` }} />
      </span>
      <span className={cn('truncate tabular-nums', r.used === undefined && 'text-muted-foreground')}>
        {memText(r)}
      </span>
    </div>
  );
}

function Pager({
  total,
  per,
  page,
  pages,
  onPer,
  onPage,
}: {
  total: number;
  per: number;
  page: number;
  pages: number;
  onPer: (n: number) => void;
  onPage: (n: number) => void;
}) {
  const from = total ? page * per + 1 : 0;
  const to = Math.min(total, page * per + per);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-muted-foreground text-xs">
      <span>
        Showing {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-2">
        <span>Rows per page</span>
        <Select value={String(per)} onValueChange={(v) => onPer(Number(v))}>
          <SelectTrigger size="sm" className="h-7 w-[70px]" aria-label="Rows per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="tabular-nums">
          Page {page + 1} of {pages}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="First page"
          disabled={page === 0}
          onClick={() => onPage(0)}
        >
          <ChevronsLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Previous page"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Next page"
          disabled={page >= pages - 1}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Last page"
          disabled={page >= pages - 1}
          onClick={() => onPage(pages - 1)}
        >
          <ChevronsRight />
        </Button>
      </div>
    </div>
  );
}

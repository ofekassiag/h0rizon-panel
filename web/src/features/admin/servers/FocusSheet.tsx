// The Focus sheet (owner pick B, 2026-11-23; mockup sheet-v1.html): one server in the wizard's review style, in a
// drawer that slides over the page from the right (owner, 2026-11-24: "a side-over/Drawer"; ui-shad/drawer.tsx, Base
// UI), 26rem wide, full width on phones; the table keeps every column behind it. ↑/↓ step through the table's current
// order without closing, Enter opens the server; Esc, the backdrop or a swipe to the right close it. Needs-you servers
// show their one fix instead of stats.
import type { AdminServer } from '@h0/core/api/types';
import { bytes, mib, uptime } from '@h0/core/format';
import { Spark } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { ArrowDown, ArrowRight, ArrowUp, Ellipsis, Play, RotateCcw, Square, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useMcTypes } from '@/features/instances/mcjarsQueries';
import { ATTENTION, fixFor, type Row, type useServerActions } from '../serverFleet';
import { Badge } from '../ui-shad/badge';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
import { Drawer, DrawerContent } from '../ui-shad/drawer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { SoftwareBadge, StatusBadge } from './badges';
import { CopyAddress } from './CopyAddress';
import { type FleetStatus, usePlayersDay, useSamples, useServerSoftware, useUptimeWeek } from './data';
import { jarIcon, MenuItems, ServerLogo, softwareLabel } from './parts';
import { parentsOf } from './proxyLinks';
import { ServerAlerts } from './ServerAlerts';
import { UpdateButton } from './UpdateButton';
import type { PendingPower } from './usePendingPower';

type Actions = ReturnType<typeof useServerActions>;

const NO_LINKS = new Map<string, string[]>();

/** A dialog, menu or list opened on top of the sheet (a confirm dialog from its ⋯ menu, say). */
const ON_TOP =
  '[role="dialog"]:not([data-slot="drawer-popup"]), [role="alertdialog"], [role="menu"], [role="listbox"]';

/** Keys inside fields, menus and dialogs belong to them, not to the sheet. */
function ownsKeys(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el?.closest) return false;
  return !!el.closest(
    // the sheet's own drawer is a dialog too; only dialogs opened on top of it keep their keys
    'input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"]:not([data-slot="drawer-popup"]), [role="listbox"]',
  );
}

export function FocusSheet({
  rows,
  openId,
  onOpenId,
  status,
  actions,
  pending,
  links = NO_LINKS,
}: {
  /** proxy uuid → the servers it lists (useProxyLinks) */
  links?: Map<string, string[]>;
  rows: Row[];
  openId: string | null;
  onOpenId: (id: string | null) => void;
  status: Map<string, FleetStatus>;
  actions: Actions;
  pending: PendingPower;
}) {
  const i = openId ? rows.findIndex((r) => r.s.uuid === openId) : -1;
  const r = i >= 0 ? rows[i] : undefined;

  // the open server left the list (filtered out, deleted): close
  useEffect(() => {
    if (openId && i < 0) onOpenId(null);
  }, [openId, i, onOpenId]);

  const go = (d: number) => {
    const next = rows[Math.min(rows.length - 1, Math.max(0, i + d))];
    if (next && next.s.uuid !== openId) onOpenId(next.s.uuid);
  };
  const nav = useRef({ go, close: () => onOpenId(null), open: () => r && actions.open(r.s) });
  nav.current = { go, close: () => onOpenId(null), open: () => r && actions.open(r.s) };

  // set while a key or pointer event that began inside a layer on top of the drawer is being handled (see onOpenChange)
  const layerEvent = useRef(false);

  useEffect(() => {
    if (!openId) return;
    const mark = (e: Event) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(ON_TOP) && !document.querySelector(ON_TOP)) return;
      layerEvent.current = true;
      setTimeout(() => {
        layerEvent.current = false;
      });
    };
    const onKey = (e: KeyboardEvent) => {
      mark(e);
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || ownsKeys(e.target)) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        nav.current.go(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Escape') nav.current.close();
      // Enter opens the sheet's server only when focus isn't on something that has its own Enter (a row, a link)
      else if (
        e.key === 'Enter' &&
        !(e.target as HTMLElement | null)?.closest?.('button,a,tr,[role=menuitem]')
      )
        nav.current.open();
    };
    // capture: Base UI's drawer stops keydown from bubbling to window, and the mark must be set before a dialog on
    // top closes itself on Esc
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', mark, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', mark, true);
    };
  }, [openId]);

  // the last server stays drawn while the drawer slides out after closing
  const last = useRef(r);
  if (r) last.current = r;
  const shown = r ?? last.current;
  const at = r
    ? i
    : shown
      ? Math.max(
          0,
          rows.findIndex((x) => x.s.uuid === shown.s.uuid),
        )
      : 0;
  return (
    <Drawer
      open={!!r}
      onOpenChange={(o, d) => {
        if (o) return;
        // Esc, a click or focus inside something opened on top of the drawer is that layer's, not a reason to close
        // the drawer under it (Base UI listens on the document, so it sees them too). A dialog that closes on Esc has
        // already left the page when this runs, so the capture-phase mark above is what tells.
        if (
          (d.reason === 'escape-key' || d.reason === 'outside-press' || d.reason === 'focus-out') &&
          (layerEvent.current || document.querySelector(ON_TOP))
        ) {
          d.cancel();
          return;
        }
        onOpenId(null);
      }}
      swipeDirection="right"
    >
      {/* the Drawer stays mounted while closed, so the very first open slides in too (it used to appear at once) */}
      {shown ? (
        <DrawerContent
          aria-label={shown.s.name}
          className="h0-shad bg-background data-[swipe-axis=x]:[--drawer-content-width:100%] data-[swipe-axis=x]:sm:[--drawer-content-width:26rem] max-sm:rounded-none max-sm:border-l-0 motion-reduce:duration-0"
        >
          <SheetBody
            key={shown.s.uuid}
            r={shown}
            index={at}
            total={rows.length}
            status={status.get(shown.s.uuid)}
            pending={pending.get(shown.s.uuid)}
            actions={actions}
            onPrev={() => go(-1)}
            onNext={() => go(1)}
            onClose={() => onOpenId(null)}
            onOpenId={onOpenId}
            proxyOf={(() => {
              const p = parentsOf(links, new Set(rows.map((x) => x.s.uuid))).get(shown.s.uuid);
              const pr = p ? rows.find((x) => x.s.uuid === p) : undefined;
              return pr ? { uuid: pr.s.uuid, name: pr.s.name } : undefined;
            })()}
            behind={(links.get(shown.s.uuid) ?? [])
              .map((id) => rows.find((x) => x.s.uuid === id))
              .filter((x): x is Row => !!x)}
          />
        </DrawerContent>
      ) : null}
    </Drawer>
  );
}

function SheetBody({
  r,
  index,
  total,
  status,
  pending,
  actions,
  onPrev,
  onNext,
  onClose,
  onOpenId,
  proxyOf,
  behind,
}: {
  onOpenId: (id: string) => void;
  /** the proxy players reach this server through */
  proxyOf?: { uuid: string; name: string };
  /** the servers this proxy lists that the list shows */
  behind: Row[];
  r: Row;
  index: number;
  total: number;
  status: FleetStatus | undefined;
  pending: PendingPower extends Map<string, infer P> ? P | undefined : never;
  actions: Actions;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const s = r.s;
  const needs = ATTENTION.has(r.st.key);
  const running = r.live;
  const samples = useSamples(running ? s.uuid_short : null);
  const sw = useServerSoftware(s.uuid_short, (s as AdminServer & { startup?: string }).startup, true);
  const types = useMcTypes().data;
  const label = sw.label ?? softwareLabel(s, status);
  const limits = s.limits as { memory?: number; disk?: number; cpu?: number };
  const diskLimit = (limits.disk ?? 0) * 1048576;
  const players = status?.reachable && status.players_online != null ? status : null;
  const day = (usePlayersDay(s.uuid_short).data ?? []).filter((v): v is number => v != null);
  const dayPeak = day.length ? Math.max(...day) : null;
  const up = useUptimeWeek(s.uuid_short).data;
  const fix = needs ? fixFor(r, actions) : null;
  const addr = s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : null;

  return (
    <>
      <div className="flex items-center gap-2 border-b px-5 py-3.5 text-muted-foreground text-xs">
        <Button
          variant="outline"
          size="icon-xs"
          aria-label="Previous server"
          disabled={index === 0}
          onClick={onPrev}
        >
          <ArrowUp />
        </Button>
        <Button
          variant="outline"
          size="icon-xs"
          aria-label="Next server"
          disabled={index >= total - 1}
          onClick={onNext}
        >
          <ArrowDown />
        </Button>
        <span className="tabular-nums">
          {index + 1} of {total}
        </span>
        <span className="flex-1" />
        <ServerAlerts uuid={s.uuid} name={s.name} />
        <Button variant="outline" size="icon-xs" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-6">
        <div className="flex items-center gap-3.5">
          <ServerLogo s={s} hasIcon={!!status?.has_icon} size={52} />
          <div className="min-w-0">
            <h2 className="h0-serif truncate text-[26px] leading-[1.15]" title={s.name}>
              {s.name}
            </h2>
            <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
              {s.owner.username} · <span className="font-mono">{s.uuid_short}</span>
            </p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <StatusBadge row={r} pending={pending} />
          {running && status && !status.reachable ? <Badge variant="warning">Not answering</Badge> : null}
          <SoftwareBadge label={label} icon={jarIcon(label, types)} />
          {sw.next ? (
            <UpdateButton s={s} next={sw.next} running={running} label={label}>
              Update to build {sw.next.number}
            </UpdateButton>
          ) : null}
          {sw.instances && sw.instances > 1 ? (
            <Badge variant="outline" asChild>
              <Link to="/servers/$id/instances" params={{ id: s.uuid_short }}>
                {sw.instances} instances ›
              </Link>
            </Badge>
          ) : null}
        </div>

        {fix ? (
          <div className="mt-4 rounded-[10px] border border-destructive/25 bg-destructive/6 px-3.5 py-3">
            <p className="font-semibold text-[14px]">{fix.title}</p>
            <p className="text-[12.5px] text-muted-foreground">{fix.why}</p>
            <Button size="sm" className="mt-3" onClick={fix.on}>
              {fix.label}
            </Button>
          </div>
        ) : (
          <p className="mt-4 text-[15px] leading-[1.65]">
            {pending ? (
              <>
                {PENDING_WORD[pending]} on <b className="font-semibold">{s.node.name}</b>…
              </>
            ) : running ? (
              <>
                Running
                {samples.last?.uptime && samples.last.uptime >= 60_000 ? (
                  <>
                    {' '}
                    for <b className="font-semibold">{uptime(samples.last.uptime)}</b>
                  </>
                ) : samples.last ? (
                  ' since a moment ago'
                ) : null}{' '}
                on <b className="font-semibold">{s.node.name}</b>.
              </>
            ) : (
              <>
                Stopped on <b className="font-semibold">{s.node.name}</b>.
              </>
            )}
            {proxyOf ? (
              <>
                {' '}
                Players come in through{' '}
                <button
                  type="button"
                  className="rounded-sm font-semibold underline decoration-muted-foreground/60 decoration-dashed underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onOpenId(proxyOf.uuid)}
                >
                  {proxyOf.name}
                </button>
                .
              </>
            ) : null}
          </p>
        )}

        {running && !fix ? (
          <Block title="Usage · last 10 min">
            <div className="grid grid-cols-2 gap-2.5">
              <UsageTile
                name="CPU"
                value={samples.last ? `${pct(samples.last.cpu_absolute)} %` : '—'}
                of={limits.cpu ? `of ${limits.cpu} %` : 'no limit'}
                values={samples.cpu}
                max={limits.cpu || undefined}
                c={2}
              />
              <UsageTile
                name="Memory"
                value={r.used !== undefined ? bytes(r.used, 1) : '—'}
                of={r.limit ? `of ${bytes(r.limit, 0)}` : 'no limit'}
                values={samples.mem}
                max={r.limit || undefined}
                c={1}
              />
              <SmallTile
                name="Disk"
                value={samples.last ? bytes(samples.last.disk_bytes, 1) : '—'}
                of={diskLimit ? `of ${bytes(diskLimit, 0)}` : 'no limit'}
              >
                <Bar pct={samples.last && diskLimit ? (samples.last.disk_bytes / diskLimit) * 100 : 0} />
              </SmallTile>
              <SmallTile
                name="Players"
                value={players ? String(players.players_online) : '—'}
                of={players ? `of ${players.players_max ?? '?'}` : status ? 'not answering' : 'unknown'}
                note={dayPeak ? `peak ${dayPeak} · 24 h` : undefined}
              >
                {day.length >= 2 && !dayPeak ? (
                  <span className="text-[11.5px] text-muted-foreground">No one joined in the last 24 h</span>
                ) : day.length >= 2 ? (
                  // the last 24 hours, one point an hour (extension player history)
                  <div
                    role="img"
                    aria-label={`Players over the last 24 hours, peak ${dayPeak}`}
                    className="sp -mx-3.5 -mb-2.5 h-8 [&_svg]:block [&_svg]:size-full"
                  >
                    <Spark values={day} max={Math.max(players?.players_max ?? 0, dayPeak ?? 0, 1)} c={3} />
                  </div>
                ) : (
                  <Bar
                    pct={
                      players?.players_max ? ((players.players_online ?? 0) / players.players_max) * 100 : 0
                    }
                  />
                )}
              </SmallTile>
            </div>
          </Block>
        ) : null}

        {up && up.share != null ? (
          <Block title="Uptime · last 7 days">
            <div className="flex items-center gap-3">
              <b className="shrink-0 font-semibold text-[15px] tabular-nums">{uptimePct(up.share)}</b>
              <div
                role="img"
                aria-label={`Running ${uptimePct(up.share)} of the last 7 days`}
                className="flex h-5 min-w-0 flex-1 gap-[2px]"
              >
                {up.slots.map((x, k) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: one slot per 6 hours
                    key={k}
                    title={`${slotWhen(k, up.slots.length)}: ${x ? SLOT_WORD[x] : 'no data'}`}
                    className={cn('h-full flex-1 rounded-[2px]', x ? SLOT_TONE[x] : 'bg-muted')}
                  />
                ))}
              </div>
            </div>
          </Block>
        ) : null}

        {behind.length ? (
          <Block title={`Behind this proxy · ${behind.length}`}>
            <ul className="divide-y overflow-hidden rounded-xl border">
              {behind.map((b) => (
                <li key={b.s.uuid}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/60"
                    onClick={() => onOpenId(b.s.uuid)}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'size-1.5 shrink-0 rounded-full',
                        b.live ? 'bg-success' : 'bg-destructive',
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{b.s.name}</span>
                    <span className="text-[12px] text-muted-foreground">{b.st.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Block>
        ) : null}

        <Block title="Details">
          <dl className="divide-y rounded-xl border text-[13px]">
            <Detail k="Address">{addr ? <CopyAddress value={addr} /> : '—'}</Detail>
            <Detail k="Node">
              {s.node.name} · {s.node.location.name}
            </Detail>
            <Detail k="Egg">{s.egg.name}</Detail>
            <Detail k="Limits">
              {[
                limits.memory ? mib(limits.memory) : 'no memory limit',
                limits.disk ? mib(limits.disk) : 'no disk limit',
                limits.cpu
                  ? `${limits.cpu / 100} ${limits.cpu === 100 ? 'thread' : 'threads'}`
                  : 'no CPU limit',
              ].join(' · ')}
            </Detail>
          </dl>
        </Block>
      </div>

      <div className="border-t px-5 py-3.5">
        <div className="flex items-center gap-2">
          {running ? (
            <>
              <Button variant="outline" size="sm" onClick={() => actions.doPower(s, 'restart')}>
                <RotateCcw />
                Restart
              </Button>
              <Button variant="outline" size="sm" onClick={() => actions.doPower(s, 'stop')}>
                <Square />
                Stop
              </Button>
            </>
          ) : !needs ? (
            <Button
              size="sm"
              className="bg-success text-black hover:bg-success/90"
              onClick={() => actions.doPower(s, 'start')}
            >
              <Play />
              Start
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon-sm" aria-label={`More for ${s.name}`}>
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top">
              <MenuItems
                entries={actions.menu(s)}
                Item={DropdownMenuItem}
                Label={DropdownMenuLabel}
                Separator={DropdownMenuSeparator}
              />
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="flex-1" />
          <Button size="sm" onClick={() => actions.open(s)}>
            Open server
            <ArrowRight />
          </Button>
        </div>
        <p className="mt-3 hidden items-center gap-2 text-[11.5px] text-muted-foreground sm:flex">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> next server <Kbd>↵</Kbd> open <Kbd>esc</Kbd> close
        </p>
      </div>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2.5 text-[11px] text-muted-foreground uppercase tracking-[.06em]">{title}</h3>
      {children}
    </section>
  );
}

/** A small tile under the graphs: a value and a bar. */
function SmallTile(p: { name: string; value: string; of: string; note?: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={`${p.name} ${p.value} ${p.of}`}
      className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card px-3.5 py-2.5"
    >
      <span className="flex items-center justify-between gap-2 text-[12.5px] text-muted-foreground">
        {p.name}
        {p.note ? <span className="truncate text-[11px]">{p.note}</span> : null}
      </span>
      <b className="truncate font-semibold text-[15px] tabular-nums leading-5">
        {p.value}
        <small className="ml-1 font-normal text-[12px] text-muted-foreground">{p.of}</small>
      </b>
      {p.children}
    </div>
  );
}

const SLOT_TONE = { up: 'bg-success', part: 'bg-warning', down: 'bg-destructive' } as const;
const SLOT_WORD = { up: 'running', part: 'stopped for a while', down: 'stopped' } as const;
const uptimePct = (share: number) => `${share >= 0.9995 ? '100' : (share * 100).toFixed(1)} %`;
/** "3 days ago" … "last 6 hours" for slot k of n (6 hours each, oldest first). */
function slotWhen(k: number, n: number) {
  const hoursAgo = (n - k) * 6;
  return hoursAgo <= 6
    ? 'last 6 hours'
    : hoursAgo < 24
      ? `${hoursAgo - 6}–${hoursAgo} h ago`
      : `${Math.floor((hoursAgo - 6) / 24) || 1} d ago`;
}

const PENDING_WORD = { start: 'Starting', restart: 'Restarting', stop: 'Stopping', kill: 'Killing' } as const;

const pct = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toString());

/** A stat tile with a live area graph, the same markup as the server Overview's CPU and Memory tiles (DS st2/Spark). */
function UsageTile(p: {
  name: string;
  value: string;
  of: string;
  values: number[];
  max?: number;
  c: number;
}) {
  return (
    <div
      role="group"
      aria-label={`${p.name} ${p.value} ${p.of}`}
      className="flex min-h-[132px] min-w-0 flex-col overflow-hidden rounded-xl border bg-card px-3.5 pt-2.5"
    >
      <div className="flex items-center justify-between text-[12.5px] text-muted-foreground">
        {p.name}
        <span className="flex items-center gap-1.5 text-[11px]">
          <span aria-hidden className="h0-live-dot size-1.5 rounded-full bg-success" />
          live
        </span>
      </div>
      <b className="mt-0.5 truncate font-semibold text-[18px] tabular-nums leading-7">
        {p.value}
        <small className="ml-1 font-normal text-[12px] text-muted-foreground">{p.of}</small>
      </b>
      {/* .sp gives the DS Spark its line colour and fill (chart slot c) */}
      <div className="sp -mx-3.5 mt-auto h-14 [&_svg]:block [&_svg]:size-full">
        {p.values.length < 2 ? (
          <span className="block px-3.5 pt-3 text-[11px] text-muted-foreground">collecting…</span>
        ) : (
          <Spark
            values={p.max ? p.values.map((v) => Math.min(v, p.max as number)) : p.values}
            max={p.max}
            c={p.c}
          />
        )}
      </div>
    </div>
  );
}

function Detail({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-3.5 py-2.5">
      <dt className="w-[72px] shrink-0 text-muted-foreground">{k}</dt>
      <dd className="min-w-0 flex-1 truncate">{children}</dd>
    </div>
  );
}

function Bar({ pct }: { pct: number }) {
  return (
    <span className="relative block h-1 overflow-hidden rounded-full bg-muted">
      <span
        className="absolute inset-y-0 left-0 rounded-full bg-foreground/80"
        style={{ width: `${Math.min(100, pct)}%` }}
      />
    </span>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border px-1 font-mono text-[10.5px] text-muted-foreground">{children}</kbd>;
}

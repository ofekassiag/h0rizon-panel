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
import { type FleetStatus, useSamples, useServerSoftware } from './data';
import { jarIcon, MenuItems, ServerLogo, softwareLabel } from './parts';
import { UpdateButton } from './UpdateButton';
import type { PendingPower } from './usePendingPower';

type Actions = ReturnType<typeof useServerActions>;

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
}: {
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
  if (!shown) return null;
  const at = r
    ? i
    : Math.max(
        0,
        rows.findIndex((x) => x.s.uuid === shown.s.uuid),
      );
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
        />
      </DrawerContent>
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
}: {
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
        <Button variant="outline" size="icon-xs" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
        <div className="flex items-center gap-3.5">
          <ServerLogo s={s} hasIcon={!!status?.has_icon} size={52} />
          <div className="min-w-0">
            <h2 className="truncate font-bold text-[22px] leading-tight tracking-[-.01em]" title={s.name}>
              {s.name}
            </h2>
            <p className="truncate text-[12.5px] text-muted-foreground">
              {s.owner.username} · <span className="font-mono">{s.uuid_short}</span>
            </p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          <StatusBadge row={r} pending={pending} />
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
          <Badge variant="outline">{s.node.location.name}</Badge>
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
          <p className="mt-4 mb-1 text-[15px] leading-[1.65]">
            {running ? (
              <>
                Running
                {samples.last?.uptime ? (
                  <>
                    {' '}
                    for <b className="font-semibold">{uptime(samples.last.uptime)}</b>
                  </>
                ) : null}
                {players ? (
                  <>
                    {' '}
                    with{' '}
                    <b className="font-semibold tabular-nums">
                      {players.players_online} of {players.players_max ?? '?'}
                    </b>{' '}
                    players
                  </>
                ) : null}{' '}
                on <b className="font-semibold">{s.node.name}</b>.
              </>
            ) : (
              <>
                Stopped on <b className="font-semibold">{s.node.name}</b>.
              </>
            )}
          </p>
        )}

        {running && !fix ? (
          <Section title="Usage · last 10 min">
            <div className="col-span-3 grid grid-cols-2 gap-2.5">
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
            </div>
            <Stat
              k="Disk"
              v={
                samples.last
                  ? `${bytes(samples.last.disk_bytes, 1)} / ${diskLimit ? bytes(diskLimit, 0) : '∞'}`
                  : '—'
              }
            >
              <Bar pct={samples.last && diskLimit ? (samples.last.disk_bytes / diskLimit) * 100 : 0} />
            </Stat>
          </Section>
        ) : null}

        <Section title="Details">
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
        </Section>

        {running && !fix ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {status?.reachable ? (
              <Badge variant="success">✓ Online</Badge>
            ) : status ? (
              <Badge variant="warning">Not answering</Badge>
            ) : null}
          </div>
        ) : null}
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-[11px] text-muted-foreground uppercase tracking-[.06em]">{title}</h3>
      <div className="grid grid-cols-[78px_1fr_auto] items-center gap-x-3 gap-y-2.5 text-[12.5px]">
        {children}
      </div>
    </section>
  );
}

function Stat({ k, v, children }: { k: string; v: string; children: ReactNode }) {
  return (
    <>
      <span className="text-muted-foreground">{k}</span>
      <span className="min-w-0">{children}</span>
      <span className="text-right tabular-nums">{v}</span>
    </>
  );
}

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
      className="flex min-h-[112px] min-w-0 flex-col overflow-hidden rounded-xl border bg-card px-3.5 pt-2.5"
    >
      <div className="flex items-center justify-between text-[12.5px] text-muted-foreground">
        {p.name}
        <span className="rounded-full border px-2 text-[11px] text-foreground leading-[18px]">live</span>
      </div>
      <b className="mt-0.5 truncate font-semibold text-[18px] tabular-nums leading-7">
        {p.value}
        <small className="ml-1 font-normal text-[12px] text-muted-foreground">{p.of}</small>
      </b>
      {/* .sp gives the DS Spark its line colour and fill (chart slot c) */}
      <div className="sp -mx-3.5 mt-auto h-10 [&_svg]:block [&_svg]:size-full">
        {p.values.length < 2 ? (
          <span className="block px-3.5 pt-3 text-[11px] text-muted-foreground">collecting…</span>
        ) : (
          <Spark values={p.values} max={p.max} c={p.c} />
        )}
      </div>
    </div>
  );
}

function Detail({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <span className="text-muted-foreground">{k}</span>
      <span className="col-span-2 min-w-0 truncate">{children}</span>
    </>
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

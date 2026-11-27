// Software step, "Ruler" (owner, 2026-11-25, picked from tools/prototypes/software-step-directions.html, direction C).
// Three ways to start: a software, a modpack (Modrinth, CurseForge, FTB, ATLauncher) or a marketplace preset. For a software you pick it by its logo,
// then the version on a timeline that slides under a fixed pointer in the middle: every version is on it, oldest on
// the left, and it fades out at both edges. Drag it, flick it with a trackpad, tap a version or use the arrow keys.
// The build steps with ‹ ›. A proxy draws its network as a line of the servers behind it.

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import type { ListingVersion } from '@h0/core/marketCatalog';
import { getVersions, type Listing, MarketError, searchCatalog } from '@h0/core/marketCatalog';
import { keepPreviousData, useQueries } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, ExternalLink, Home, Loader2, Plus, Search, X } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { pickPackVersion } from '@/features/instances/modpack';
import { Button } from '../../ui-shad/button';
import { cn } from '../../ui-shad/cn';
import { Input } from '../../ui-shad/input';
import { Switch } from '../../ui-shad/switch';
import { AddServer, CapIcon, capsFor, OutsideAddress, useNet } from '../bits';
import {
  autoSetup,
  pickTile,
  type SoftwareProps,
  type SwStart,
  type SwTile,
  type SwType,
  TILES,
  useSw,
  type Ver,
  versionsFor,
} from '../model';
import { PackUpload } from './PackUpload';

const STARTS: [SwStart, string][] = [
  ['software', 'Software'],
  ['modpack', 'Modpack'],
  ['preset', 'Preset'],
];
const GROUPS: [SwType, string][] = [
  ['plugins', 'Plugins'],
  ['modded', 'Mods'],
  ['vanilla', 'Vanilla'],
  ['proxy', 'Proxy'],
];
const fmt = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * Arrow keys between the items of a group (owner, 2026-11-26: keyboard for everything). Items are the
 * `[data-nav]` elements inside the container; in a grid the column count is read from the layout. `select` also
 * clicks the item it lands on (radio groups pick as you move, like native radios).
 */
export function arrowNav(e: KeyboardEvent<HTMLElement>, o: { grid?: boolean; select?: boolean } = {}) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-nav]')].filter(
    (x) => !(x as HTMLButtonElement).disabled,
  );
  const i = items.findIndex((x) => x === document.activeElement || x.contains(document.activeElement));
  if (i < 0 || !items.length) return;
  const cols = o.grid ? Math.max(1, items.filter((x) => x.offsetTop === items[0]!.offsetTop).length) : 1;
  const by: Record<string, number> = o.grid
    ? { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }
    : { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
  let j: number;
  if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = items.length - 1;
  else if (by[e.key] !== undefined) j = Math.min(items.length - 1, Math.max(0, i + by[e.key]!));
  else return;
  e.preventDefault();
  const t = items[j]!;
  t.focus();
  if (o.select && j !== i) t.click();
}

/** A segmented control with one pill that slides under the picked option. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  className?: string;
}) {
  const i = Math.max(
    0,
    options.findIndex(([v]) => v === value),
  );
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('relative grid w-fit rounded-lg border p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      onKeyDown={(e) => arrowNav(e, { select: true })}
    >
      <span
        aria-hidden="true"
        className="bg-primary absolute inset-y-1 left-1 rounded-md transition-transform duration-200 ease-(--ease-in-out) motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${i * 100}%)`,
        }}
      />
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          tabIndex={v === value ? 0 : -1}
          data-nav=""
          onClick={() => onChange(v)}
          className={cn(
            'relative h-7 rounded-md px-4 text-sm whitespace-nowrap transition-colors duration-200',
            v === value
              ? 'text-primary-foreground font-medium'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** "1.21.4" → "1.21": a new line starts a major tick. */
const line = (v: string) => /^(\d+\.\d+)/.exec(v)?.[1] ?? v;

/** Where typed text lands on an oldest → newest list: the exact version, else the newest that starts with it. */
export function findVersion(versions: string[], typed: string): number {
  const t = typed.toLowerCase();
  const exact = versions.findIndex((v) => v.toLowerCase() === t);
  if (exact >= 0) return exact;
  for (let k = versions.length - 1; k >= 0; k--) if (versions[k]!.toLowerCase().startsWith(t)) return k;
  return -1;
}

/**
 * The version timeline. `versions` run oldest → newest; the strip slides so `value` sits under the fixed pointer.
 * Exported for its tests.
 */
export function TimeRuler({
  versions,
  value,
  onChange,
  label = 'Version',
}: {
  versions: string[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const longest = versions.reduce((n, v) => Math.max(n, v.length), 0);
  const step = Math.min(96, Math.max(56, longest * 7 + 18));
  const idx = Math.max(0, versions.indexOf(value));
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; pos: number; moved: boolean } | null>(null);
  const wheel = useRef(0);
  const [typed, setTyped] = useState('');
  const typeT = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typeT.current), []);
  const max = Math.max(0, versions.length - 1) * step;
  const clamp = (p: number) => Math.min(max, Math.max(0, p));
  const pos = drag ?? idx * step;
  const pick = (k: number) => {
    const v = versions[Math.min(versions.length - 1, Math.max(0, k))];
    if (v && v !== value) onChange(v);
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, pos: idx * step, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved && Math.abs(dx) < 4) return;
    s.moved = true;
    const p = clamp(s.pos - dx);
    setDrag(p);
    pick(Math.round(p / step));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s || s.moved) return;
    // a tap: the version under the finger
    const b = e.currentTarget.getBoundingClientRect();
    pick(idx + Math.round((e.clientX - (b.left + b.width / 2)) / step));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const by: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -5,
      PageUp: 5,
      Home: -versions.length,
      End: versions.length,
    };
    const d = by[e.key];
    if (d !== undefined) {
      e.preventDefault();
      setTyped('');
      pick(idx + d);
      return;
    }
    // typing a version jumps to it: "1.20" lands on the newest 1.20.x, "1.20.1" on that one
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let next: string | null = null;
    if (e.key === 'Backspace') next = typed.slice(0, -1);
    else if (e.key === 'Escape' && typed) next = '';
    else if (/^[0-9a-z.-]$/i.test(e.key)) next = typed + e.key.toLowerCase();
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    setTyped(next);
    clearTimeout(typeT.current);
    typeT.current = setTimeout(() => setTyped(''), 1200);
    if (!next) return;
    const k = findVersion(versions, next);
    if (k >= 0) pick(k);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(0, versions.length - 1)}
      aria-valuenow={idx}
      aria-valuetext={value || 'none'}
      aria-keyshortcuts="ArrowLeft ArrowRight Home End PageUp PageDown"
      title="Drag, use the arrow keys, or type a version"
      data-testid="time-ruler"
      onKeyDown={key}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
      onWheel={(e) => {
        const d = e.shiftKey ? e.deltaY : e.deltaX;
        if (!d) return;
        wheel.current += d;
        if (Math.abs(wheel.current) < 40) return;
        pick(idx + Math.sign(wheel.current));
        wheel.current = 0;
      }}
      className="h0-ruler focus-visible:ring-ring/50 relative h-16 cursor-grab touch-none overflow-hidden rounded-md outline-none select-none focus-visible:ring-[3px] active:cursor-grabbing"
    >
      <div
        className={cn('absolute top-0 bottom-0 left-1/2 flex', drag === null && 'h0-ruler-ease')}
        style={{ transform: `translateX(${-pos - step / 2}px)` }}
      >
        {versions.map((v, k) => {
          const major = k === 0 || line(versions[k - 1]!) !== line(v);
          const on = k === idx;
          return (
            <div key={v} className="relative h-full shrink-0" style={{ width: step }}>
              {/* the half-step tick between two versions */}
              <i className="bg-border absolute top-[18px] left-0 h-2 w-px" />
              <i
                className={cn(
                  'absolute left-1/2 w-px -translate-x-1/2',
                  major ? 'bg-muted-foreground top-2 h-[22px]' : 'bg-muted-foreground/50 top-[14px] h-4',
                )}
              />
              <span
                className={cn(
                  'absolute top-[36px] left-1/2 -translate-x-1/2 font-mono text-[11px] whitespace-nowrap transition-colors duration-150',
                  on
                    ? 'text-foreground font-medium'
                    : major
                      ? 'text-muted-foreground'
                      : 'text-muted-foreground/60',
                )}
              >
                {v}
              </span>
            </div>
          );
        })}
      </div>
      {typed ? (
        <span
          aria-live="polite"
          className={cn(
            'bg-popover absolute top-1 left-[calc(50%+10px)] rounded-md border px-1.5 py-0.5 font-mono text-[11px] shadow-sm',
            findVersion(versions, typed) < 0 && 'text-destructive',
          )}
        >
          {typed}
        </span>
      ) : null}
      {/* the fixed pointer */}
      <span
        aria-hidden="true"
        className="bg-brand absolute top-0 left-1/2 h-[34px] w-0.5 -translate-x-1/2 rounded-full"
      >
        <span className="border-t-brand absolute -top-px left-1/2 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent" />
      </span>
    </div>
  );
}

function Chip({ t, on, onPick, first }: { t: SwTile; on: boolean; onPick: () => void; first?: boolean }) {
  const logo = softwareLogo(t.id);
  return (
    <button
      type="button"
      aria-pressed={on}
      data-nav=""
      tabIndex={on || first ? 0 : -1}
      title={t.eol ? `${t.name}: no longer updated` : t.line}
      onClick={onPick}
      className={cn(
        'group flex min-w-[52px] shrink-0 flex-col items-center gap-1.5 rounded-xl border border-transparent px-1.5 pt-2.5 pb-2 transition-colors duration-150',
        on ? 'bg-accent border-border' : 'hover:bg-accent/50',
      )}
    >
      {logo ? (
        <img
          src={logo}
          alt=""
          className="size-7 [image-rendering:pixelated] transition-transform duration-200 ease-(--ease-out) group-hover:-translate-y-0.5 motion-reduce:transition-none"
        />
      ) : (
        <span className="bg-muted size-7 rounded" />
      )}
      <span
        className={cn(
          'h0-mc',
          on ? 'text-foreground' : 'text-muted-foreground',
          t.eol && 'decoration-warning line-through',
        )}
      >
        {t.name}
      </span>
    </button>
  );
}

/**
 * Text whose changed characters roll in (owner, 2026-11-25: "animation to the changing numbers"). Each character is
 * keyed by its place and value, so only the ones that changed remount and play `h0-roll-up` / `h0-roll-down`
 * (shad.css); the rest stay put. A fade only under reduced motion. Screen readers get the whole text once.
 */
export function RollingText({ text, dir, className }: { text: string; dir: 1 | -1; className?: string }) {
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  return (
    <span className={cn('relative inline-flex overflow-hidden align-baseline', className)}>
      <span className="sr-only">{text}</span>
      {[...text].map((c, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the place is the identity: a changed character remounts
          key={`${i}:${c}`}
          aria-hidden="true"
          className={cn(
            'inline-block whitespace-pre',
            !first.current && (dir > 0 ? 'h0-roll-up' : 'h0-roll-down'),
          )}
          style={first.current ? undefined : { animationDelay: `${i * 18}ms` }}
        >
          {c}
        </span>
      ))}
    </span>
  );
}

/** The big readout over the timeline: what you picked, in the dialog's Fraunces. */
function Readout({
  logo,
  name,
  version,
  sub,
}: {
  logo?: string | null;
  name: string;
  version?: ReactNode;
  sub: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      {logo ? <img src={logo} alt="" className="size-10 shrink-0 [image-rendering:pixelated]" /> : null}
      <div className="min-w-0">
        <p className="h0d-title truncate text-[28px] leading-tight">
          {name}{' '}
          {version ? (
            <em className="text-muted-foreground font-mono text-[22px] not-italic">{version}</em>
          ) : null}
        </p>
        <p className="text-muted-foreground truncate text-xs">{sub}</p>
      </div>
    </div>
  );
}

function SoftwarePane({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const { SW_TILES, BUILDS } = L;
  const tile = SW_TILES.find((t) => t.id === sw.tile) ?? SW_TILES[0]!;
  const proxy = sw.type === 'proxy';
  const vers = versionsFor(sw, L);
  const ver: Ver | undefined = vers.find((v) => v.id === sw.version);
  // which way the version moved, so its digits roll up for newer and down for older
  const at = vers.findIndex((v) => v.id === sw.version);
  const prev = useRef(at);
  const dir = at < prev.current ? 1 : -1;
  useEffect(() => {
    prev.current = at;
  }, [at]);
  const oldestFirst = vers.map((v) => v.id).reverse();
  const b = BUILDS.indexOf(sw.build);
  const [num, ...rest] = sw.build.split(' · ');
  const stepBuild = (by: number) => {
    const n = BUILDS[b + by];
    if (n) set({ build: n });
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      <div
        className="flex flex-wrap gap-x-3 gap-y-2 sm:flex-nowrap sm:justify-between"
        role="group"
        aria-label="Software"
        onKeyDown={(e) => arrowNav(e, { select: true })}
      >
        {GROUPS.map(([k, label]) => {
          const tiles = SW_TILES.filter((t) => t.type === k);
          if (!tiles.length) return null;
          return (
            <div key={k} className="grid grid-cols-1 gap-1.5">
              <span className="text-muted-foreground text-[11px] tracking-[0.08em] uppercase">{label}</span>
              <div className="flex flex-wrap gap-1 sm:flex-nowrap">
                {tiles.map((t) => (
                  <Chip
                    key={t.id}
                    t={t}
                    on={sw.tile === t.id}
                    first={!SW_TILES.some((x) => x.id === sw.tile) && t === SW_TILES[0]}
                    onPick={() => set(pickTile(t.id, L))}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-[min(100%,260px)] flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <p
                className="h0-serif text-[34px] leading-none whitespace-nowrap sm:text-[44px]"
                style={{ fontWeight: 400, fontVariationSettings: '"opsz" 144' }}
              >
                {tile.name}{' '}
                {sw.version ? (
                  <RollingText text={sw.version} dir={dir} className="text-brand tabular-nums" />
                ) : (
                  <em className="text-muted-foreground not-italic">{L.loading.versions ? '…' : ''}</em>
                )}
              </p>
              <span className="text-muted-foreground min-w-0 truncate text-[13px]">
                {tile.eol ? (
                  <span className="text-destructive">No longer updated. Velocity is its successor.</span>
                ) : (
                  [
                    tile.line,
                    ver?.date ? `released ${ver.date}` : null,
                    ver?.java ? `Java ${ver.java}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                )}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-x-4 gap-y-1.5 text-sm sm:flex-col sm:items-end">
            {sw.type === 'vanilla' || proxy ? null : (
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">{sw.type === 'modded' ? 'Loader' : 'Build'}</span>
                <span
                  className="flex items-center rounded-md border"
                  title={[b === 0 ? 'The newest' : b > 0 ? 'An older one' : '', ...rest]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  <button
                    type="button"
                    aria-label="Older build"
                    disabled={b < 0 || b >= BUILDS.length - 1}
                    onClick={() => stepBuild(1)}
                    className="text-muted-foreground hover:text-foreground flex size-7 items-center justify-center disabled:opacity-30"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="min-w-12 text-center font-mono text-xs tabular-nums" aria-live="polite">
                    {sw.build ? (
                      num
                    ) : (
                      <Loader2 className="mx-auto size-3.5 animate-spin" aria-label="Loading" />
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label="Newer build"
                    disabled={b <= 0}
                    onClick={() => stepBuild(-1)}
                    className="text-muted-foreground hover:text-foreground flex size-7 items-center justify-center disabled:opacity-30"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </span>
              </span>
            )}
            {proxy ? null : (
              // biome-ignore lint/a11y/noLabelWithoutControl: the Radix switch inside is the control
              <label className="text-muted-foreground flex cursor-pointer items-center gap-2 text-xs">
                <Switch
                  size="sm"
                  checked={sw.channel === 'snapshots'}
                  onCheckedChange={(c) =>
                    set({
                      channel: c ? 'snapshots' : 'releases',
                      version: (c ? L.SNAPSHOTS : L.RELEASES)[0]?.id ?? '',
                      build: '',
                    })
                  }
                />
                Snapshots
              </label>
            )}
          </div>
        </div>
        {oldestFirst.length ? (
          <TimeRuler
            versions={oldestFirst}
            value={sw.version}
            onChange={(v) => set({ version: v, build: '' })}
          />
        ) : (
          <div className="text-muted-foreground flex h-16 items-center justify-center gap-2 rounded-md border border-dashed text-sm">
            {L.loading.versions ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Loading versions…
              </>
            ) : (
              'No versions listed.'
            )}
          </div>
        )}
        {sw.channel === 'snapshots' && !proxy ? (
          <p className="text-warning text-xs">
            An experimental snapshot. Use a new world: it can’t go back to a release.
          </p>
        ) : null}
      </div>

      {proxy ? (
        <ProxyNet sw={sw} set={set} name={name} />
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
          {capsFor(sw).map(([c, s]) => (
            <li key={c} className={cn('flex items-center gap-1.5', s === 'no' && 'text-muted-foreground')}>
              <CapIcon s={s} /> {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The proxy's network as one line: the proxy, then the servers behind it (the first is where players land). */
function ProxyNet({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const net = useNet(sw, set);
  const vel = sw.tile === 'velocity';
  // pills on screen when the step opened don't animate; ones added afterwards pop in (and leave by fading)
  const ids = [...net.rows.map((r) => r.s.id), ...sw.outside];
  const seen = useRef(new Set(ids));
  const fresh = (id: string) => !seen.current.has(id);
  useEffect(() => {
    for (const id of ids) seen.current.add(id);
  });
  const [leaving, setLeaving] = useState<string[]>([]);
  const removeOutside = (a: string) => {
    setLeaving((x) => [...x, a]);
    setTimeout(() => {
      net.removeOutside(a);
      seen.current.delete(a);
      setLeaving((x) => x.filter((y) => y !== a));
    }, 150);
  };
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        className="flex flex-wrap items-center gap-y-2 text-xs"
        aria-label="Servers behind the proxy"
        role="group"
      >
        <span className="bg-accent flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-medium">
          {softwareLogo(sw.tile) ? (
            <img src={softwareLogo(sw.tile)!} alt="" className="size-3.5 [image-rendering:pixelated]" />
          ) : null}
          {name || 'the proxy'}
        </span>
        {net.rows.map(({ s, on }) => (
          <span key={s.id} className="flex items-center">
            <span
              className={cn(
                'h-px w-4 transition-colors duration-150',
                on ? 'bg-muted-foreground' : 'bg-border',
                fresh(s.id) && 'h0-wire-in',
              )}
            />
            <span
              className={cn(
                'flex h-7 items-center gap-1 rounded-full border pr-1 pl-2.5 transition-[background-color,border-color] duration-150',
                fresh(s.id) && 'h0-pill-in',
                on ? (net.lobby === s.id ? 'border-brand/60 bg-brand/10' : 'bg-background') : 'border-dashed',
              )}
            >
              <span className={cn('size-1.5 rounded-full', s.up ? 'bg-success' : 'bg-muted-foreground')} />
              <span className={on ? '' : 'text-muted-foreground'}>{s.name}</span>
              {on ? (
                <>
                  <button
                    type="button"
                    onClick={() => net.makeLobby(s.id)}
                    aria-pressed={net.lobby === s.id}
                    className={cn(
                      'flex h-5 items-center gap-1 rounded-full px-1.5',
                      net.lobby === s.id ? 'text-brand' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Home className="size-3" />
                    {net.lobby === s.id ? 'lands here' : 'land'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Disconnect ${s.name}`}
                    onClick={() => net.toggle(s.id)}
                    className="text-muted-foreground hover:text-foreground flex size-5 items-center justify-center rounded-full"
                  >
                    <X className="size-3" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  aria-label={`Connect ${s.name}`}
                  onClick={() => net.toggle(s.id)}
                  className="text-muted-foreground hover:text-foreground flex size-5 items-center justify-center rounded-full"
                >
                  <Plus className="size-3" />
                </button>
              )}
            </span>
          </span>
        ))}
        {sw.outside.map((a) => (
          <span key={a} className={cn('flex items-center', leaving.includes(a) && 'h0-pill-out')}>
            <span className={cn('bg-muted-foreground h-px w-4', fresh(a) && 'h0-wire-in')} />
            <span
              className={cn(
                'flex h-7 items-center gap-1 rounded-full border pr-1 pl-2.5 font-mono',
                fresh(a) && 'h0-pill-in',
              )}
            >
              {a}
              <button
                type="button"
                aria-label={`Remove ${a}`}
                disabled={leaving.includes(a)}
                onClick={() => removeOutside(a)}
                className="text-muted-foreground hover:text-foreground flex size-5 items-center justify-center rounded-full"
              >
                <X className="size-3" />
              </button>
            </span>
          </span>
        ))}
        <span className="bg-border ml-0 h-px w-4" />
        <AddServer hidden={net.hidden} onAdd={net.add}>
          <Button size="sm" variant="outline" className="h-7 rounded-full border-dashed text-xs">
            <Plus className="size-3.5" /> server
          </Button>
        </AddServer>
        <OutsideAddress onAdd={net.addOutside} className="ml-1" />
      </div>
      {net.rows.length || net.hidden.length ? null : (
        <p className="text-muted-foreground text-xs">
          {L.loading.network ? 'Loading this owner’s servers…' : 'This owner has no other Minecraft servers.'}
        </p>
      )}
      {sw.connect.length + sw.outside.length ? null : (
        <p className="text-destructive text-xs">Connect at least one server.</p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <span className="text-muted-foreground">Forwarding</span>
        <Segmented
          label="Forwarding"
          className="p-0.5 [&_button]:h-6 [&_button]:text-xs"
          value={sw.forwarding}
          options={
            vel
              ? [
                  ['modern', 'Modern'],
                  ['legacy', 'Legacy'],
                ]
              : [['legacy', 'Legacy']]
          }
          onChange={(f) => set({ forwarding: f })}
        />
        <span className="text-muted-foreground">
          {sw.forwarding === 'modern' ? 'Secure. Paper 1.13+ servers.' : 'BungeeCord style. Older servers.'}
        </span>
      </div>
      <ul className="grid gap-1.5 text-xs">
        {autoSetup(sw).map(([a, b]) => (
          <li key={a} className="flex gap-2">
            <Check className="text-success mt-0.5 size-3.5 shrink-0" />
            <span>
              {a} <span className="text-muted-foreground">· {b}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every installable modpack source, searched together (owner, 2026-11-26: no source switch, one list). */
const PACK_SOURCES: [ProviderId, string][] = [
  ['modrinth', 'Modrinth'],
  ['curseforge', 'CurseForge'],
  ['ftb', 'FTB'],
  ['atlauncher', 'ATLauncher'],
];
/** Hits taken from each source, interleaved so no source buries another. */
const PER_SOURCE = 6;
const TECHNIC = 'https://www.technicpack.net/modpacks';

/** Our marketplace page for a pack, opened in a new tab: the wizard is a dialog and stays where it is. */
function MarketLink({ provider, id, title }: { provider: ProviderId; id: string; title: string }) {
  return (
    <a
      href={`/market/${provider}/${encodeURIComponent(id)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View ${title} in marketplace`}
      title="View in marketplace"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring/50 inline-flex no-underline h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs transition-colors duration-150 outline-none focus-visible:ring-[3px]"
    >
      <ExternalLink className="size-3.5" aria-hidden="true" />
      <span>Marketplace</span>
    </a>
  );
}

/**
 * Modpacks from Modrinth, CurseForge, FTB and ATLauncher in one list (owner, 2026-11-26): one search asks every
 * source, a source that fails is named under the list and the others still show. Picking one takes its newest
 * installable version, which sets the loader and Minecraft version. Technic's API answers this server with a
 * Cloudflare challenge, so Technic packs come as an uploaded zip (PackUpload), or as their Modrinth/CurseForge copy.
 */
function ModpackPane({ sw, set }: SoftwareProps) {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const results = useQueries({
    queries: PACK_SOURCES.map(([provider]) => ({
      queryKey: ['admin', 'create', 'modpacks', provider, dq],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        searchCatalog(provider, { category: 'modpack', q: dq || undefined, sort: 'downloads' }, signal),
      // keep this source's last page while typing
      placeholderData: keepPreviousData,
      retry: false,
      staleTime: 60_000,
    })),
  });
  const hits: { l: Listing; provider: ProviderId; name: string }[] = [];
  for (let i = 0; i < PER_SOURCE; i++) {
    PACK_SOURCES.forEach(([provider, name], k) => {
      const l = results[k]?.data?.hits?.[i];
      if (l) hits.push({ l, provider, name });
    });
  }
  const failed = PACK_SOURCES.flatMap(([, name], k) => {
    const r = results[k];
    if (!r?.isError) return [];
    return [`${name}: ${r.error instanceof MarketError ? r.error.message : 'didn’t answer.'}`];
  });
  const loading = results.some((r) => r.isLoading);
  const pick = async (l: Listing, provider: ProviderId) => {
    setBusy(`${provider}:${l.project_id}`);
    setErr(null);
    set({ pack: null });
    try {
      const vs = (await getVersions(provider, l.project_id, { category: 'modpack' })) ?? [];
      const v = pickPackVersion(vs as ListingVersion[], provider);
      if (!v) throw new Error(`${l.title} has no version this panel can set up.`);
      set({ pack: { provider, project_id: l.project_id, title: l.title, ...v }, upload: null });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const p = sw.pack;
  // ATLauncher publishes no download counts
  const count = (l: Listing, provider: ProviderId) =>
    provider !== 'atlauncher' && typeof l.downloads === 'number' && Number.isFinite(l.downloads)
      ? fmt.format(l.downloads)
      : null;

  return (
    <div className="grid grid-cols-1 gap-4">
      {p ? (
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <Readout
              logo={softwareLogo(p.software)}
              name={p.title}
              sub={`${TILES.find((t) => t.id === p.software)?.name ?? p.software} ${p.version} · pack ${p.version_number}`}
            />
          </div>
          <MarketLink provider={p.provider} id={p.project_id} title={p.title} />
        </div>
      ) : null}
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          aria-label="Search modpacks"
          placeholder="Search modpacks"
          className="pl-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {err ? <p className="text-destructive text-xs">{err}</p> : null}
      <div
        role="group"
        aria-label="Modpacks"
        onKeyDown={(e) => arrowNav(e, { grid: true })}
        className="h0-scroll h0-scroll-fade -mx-1 max-h-[min(300px,40dvh)] overflow-x-hidden overflow-y-auto px-1 py-1"
      >
        {hits.length ? null : loading ? (
          <p className="text-muted-foreground flex items-center justify-center gap-2 py-6 text-sm">
            <Loader2 className="size-4 animate-spin" /> Loading modpacks…
          </p>
        ) : failed.length === PACK_SOURCES.length ? (
          <p className="text-muted-foreground py-6 text-center text-sm">
            The marketplace didn’t answer. Try again.
          </p>
        ) : (
          <p className="text-muted-foreground py-6 text-center text-sm">
            {dq ? `No modpacks match “${dq}”.` : 'No modpacks found.'}
          </p>
        )}
        {/* cards (owner, 2026-11-26): fixed rows, text clamped, never wider than the dialog */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {hits.map(({ l, provider, name }) => {
            const key = `${provider}:${l.project_id}`;
            const on = p?.provider === provider && p?.project_id === l.project_id;
            const n = count(l, provider);
            const logo = platformLogo(provider);
            return (
              <div key={key} className="relative min-w-0">
                <button
                  type="button"
                  aria-pressed={on}
                  data-nav=""
                  onClick={() => void pick(l, provider)}
                  className={cn(
                    'relative flex h-full w-full min-w-0 flex-col gap-2 rounded-xl border p-3 pb-9 text-left transition-[background-color,border-color] duration-150',
                    on ? 'border-brand/70 bg-brand/10' : 'hover:bg-accent/50 hover:border-border',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5 pr-5">
                    {l.icon_url ? (
                      <img
                        src={l.icon_url}
                        alt=""
                        className="size-10 shrink-0 rounded-lg object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="bg-muted size-10 shrink-0 rounded-lg" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm leading-snug font-medium break-words">
                        {l.title}
                      </span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {[l.author, n].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </span>
                  <span className="text-muted-foreground line-clamp-2 min-h-[2lh] text-xs break-words">
                    {l.description}
                  </span>
                  <span className="sr-only">, from {name}</span>
                  <span className="absolute top-2 right-2">
                    {busy === key ? (
                      <Loader2 className="size-4 animate-spin" aria-label="Checking" />
                    ) : on ? (
                      <Check className="text-brand size-4" />
                    ) : null}
                  </span>
                </button>
                <span className="text-muted-foreground pointer-events-none absolute bottom-2.5 left-3 flex items-center gap-1.5 text-xs">
                  {logo ? <img src={logo} alt="" className="size-3.5 shrink-0 object-contain" /> : null}
                  <span>{name}</span>
                </span>
                <span className="absolute right-2 bottom-2">
                  <MarketLink provider={provider} id={l.project_id} title={l.title} />
                </span>
              </div>
            );
          })}
        </div>
      </div>
      {failed.length && failed.length < PACK_SOURCES.length ? (
        <ul
          role="status"
          className="text-muted-foreground grid gap-0.5 text-xs"
          aria-label="Sources not shown"
        >
          {failed.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Its loader and Minecraft version are installed first, then the pack’s mods and configs.
      </p>
      <PackUpload sw={sw} set={set} />
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span>
          Technic blocks requests from this server. Many Technic packs are on Modrinth or CurseForge too:
          search for them above. Otherwise download the pack in your browser and upload the zip.
        </span>
        <a
          href={TECHNIC}
          target="_blank"
          rel="noopener noreferrer"
          className="text-foreground inline-flex items-center gap-1 underline-offset-2 hover:underline"
        >
          Browse Technic modpacks <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </p>
    </div>
  );
}

function PresetPane({ sw, set }: SoftwareProps) {
  const L = useSw();
  const p = L.PRESETS.find((x) => x.id === sw.modpack);
  return (
    <div className="grid grid-cols-1 gap-4">
      {p ? (
        <Readout
          logo={softwareLogo(p.software)}
          name={p.name}
          sub={`${p.software} ${p.version} · by ${p.by}`}
        />
      ) : null}
      <div
        role="listbox"
        aria-label="Presets"
        className="h0-scroll h0-scroll-fade -mx-1 grid max-h-[320px] gap-0.5 overflow-x-hidden overflow-y-auto px-1 py-1"
        onKeyDown={(e) => arrowNav(e)}
      >
        {L.PRESETS.length ? null : (
          <p className="text-muted-foreground py-6 text-center text-sm">
            {L.loading.presets ? 'Loading…' : 'No presets in the marketplace yet.'}
          </p>
        )}
        {L.PRESETS.map((x) => {
          const on = sw.modpack === x.id;
          const logo = softwareLogo(x.software);
          return (
            <button
              key={x.id}
              type="button"
              role="option"
              aria-selected={on}
              data-nav=""
              onClick={() => set({ modpack: x.id })}
              className={cn(
                'flex items-center gap-3 rounded-md px-2 py-2 text-left transition-colors duration-150',
                on ? 'bg-accent' : 'hover:bg-accent/50',
              )}
            >
              {logo ? (
                <img src={logo} alt="" className="size-8 shrink-0 [image-rendering:pixelated]" />
              ) : (
                <span className="bg-muted size-8 shrink-0 rounded" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{x.name}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {x.software} {x.version} · by {x.by}
                  {x.summary ? ` · ${x.summary}` : ''}
                </span>
              </span>
              <Check className={cn('size-4 shrink-0', on ? 'opacity-100' : 'opacity-0')} />
            </button>
          );
        })}
      </div>
      <p className="text-muted-foreground text-xs">
        A preset brings its software, add-ons, settings and world.
      </p>
    </div>
  );
}

export function Ruler(props: SoftwareProps) {
  const { sw, set } = props;
  const L = useSw();
  const choose = (s: SwStart) => {
    if (s === sw.start) return;
    if (s === 'preset') set({ start: s, modpack: sw.modpack || L.PRESETS[0]?.id || '' });
    else set({ start: s });
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <Segmented label="Start from" value={sw.start} options={STARTS} onChange={choose} />
      <div key={sw.start} className="anim-step">
        {sw.start === 'software' ? (
          <SoftwarePane {...props} />
        ) : sw.start === 'modpack' ? (
          <ModpackPane {...props} />
        ) : (
          <PresetPane {...props} />
        )}
      </div>
    </div>
  );
}

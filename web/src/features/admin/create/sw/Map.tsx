// Software step, "Map" style: spatial. Kind is a row of big cards; versions sit on a timeline (oldest left, newest
// right, snapshots past the line in amber) that you click or walk with ← →. A proxy is a diagram: the proxy on top,
// your servers on an arc below; click one to wire it in, the numbers are the try order and the house is the lobby.
import { Globe, Home, Loader2, Plus } from 'lucide-react';
import { cn } from '../../ui-shad/cn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui-shad/select';
import { ToggleGroup, ToggleGroupItem } from '../../ui-shad/toggle-group';
import { AddServer, CapIcon, capsFor, Glyph, OutsideAddress, useNet } from '../bits';
import {
  autoSetup,
  pickTile,
  pickType,
  type SoftwareProps,
  SW_TYPES,
  type Sw,
  useSw,
  type Ver,
} from '../model';

/** The newest `n` versions, plus the chosen one when it is older, so the timeline stays readable. */
const windowOf = (list: Ver[], value: string, n: number) => {
  const head = list.slice(0, n);
  const cur = list.find((v) => v.id === value);
  return cur && !head.includes(cur) ? [...head.slice(0, n - 1), cur] : head;
};

export function MapStep({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const { SW_TILES, RELEASES, SNAPSHOTS } = L;
  const isSw = sw.start === 'software';
  const tile = SW_TILES.find((t) => t.id === sw.tile) ?? SW_TILES[0]!;
  const all = [...RELEASES, ...SNAPSHOTS];
  const pick = (version: string) =>
    set({ version, build: '', channel: SNAPSHOTS.some((s) => s.id === version) ? 'snapshots' : 'releases' });
  const older =
    all.length > 8 ? (
      <Select value={sw.version} onValueChange={pick}>
        <SelectTrigger size="sm" className="h-7 w-auto text-xs" aria-label="All versions">
          <SelectValue placeholder="All versions" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {all.map((v) => (
            <SelectItem key={v.id} value={v.id} className="font-mono text-xs">
              {v.id}
              {v.experimental ? ' · snapshot' : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null;
  return (
    <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
      <div role="radiogroup" aria-label="Kind" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {[
          ...SW_TYPES.map((t) => ({ id: t.id, name: t.name, on: isSw && sw.type === t.id })),
          { id: 'pack' as const, name: 'Presets', on: !isSw },
        ].map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={k.on}
            onClick={() =>
              set(k.id === 'pack' ? { start: 'preset', modpack: L.PRESETS[0]?.id ?? '' } : pickType(k.id, L))
            }
            className={cn(
              'flex flex-col items-center gap-2 rounded-xl border px-2 pt-4 pb-3 text-sm outline-none transition-[background-color,border-color,transform] duration-150 ease-(--ease-out)',
              'focus-visible:ring-ring/50 focus-visible:ring-[3px] active:scale-[0.98]',
              k.on ? 'border-brand bg-brand/10 font-medium' : 'hover:bg-accent/50',
            )}
          >
            <Glyph kind={k.id === 'pack' ? 'preset' : k.id} className="size-10 rounded-lg [&_svg]:size-5" />
            {k.name}
          </button>
        ))}
      </div>

      <div key={`${sw.start}-${sw.type}`} className="anim-step grid gap-4 [&>*]:min-w-0">
        {!isSw ? (
          <Packs sw={sw} set={set} />
        ) : (
          <>
            <div role="radiogroup" aria-label="Software" className="flex flex-wrap gap-1.5">
              {SW_TILES.filter((t) => t.type === sw.type).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={sw.tile === t.id}
                  onClick={() => set(pickTile(t.id, L))}
                  className={cn(
                    'flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors duration-150',
                    sw.tile === t.id
                      ? 'border-primary bg-primary text-primary-foreground font-medium'
                      : 'hover:bg-accent',
                  )}
                >
                  {t.name}
                  {t.eol ? (
                    <span className="bg-destructive size-1.5 rounded-full" title="End of life" />
                  ) : null}
                  {t.tag === 'Recommended' && sw.tile !== t.id ? (
                    <span className="text-muted-foreground text-[11px]">recommended</span>
                  ) : null}
                </button>
              ))}
              <span className="text-muted-foreground ml-1 self-center text-xs">
                {tile.eol ? 'No longer updated. Velocity replaces it.' : tile.line}
              </span>
            </div>

            {sw.type === 'proxy' ? (
              <>
                <Timeline
                  list={windowOf(RELEASES, sw.version, 8)}
                  snaps={[]}
                  value={sw.version}
                  onChange={pick}
                  extra={older}
                  loading={L.loading.versions}
                />
                <Graph sw={sw} set={set} name={name} />
              </>
            ) : (
              <>
                <Timeline
                  list={windowOf(RELEASES, sw.version, 8)}
                  snaps={windowOf(SNAPSHOTS, sw.version, 3)}
                  value={sw.version}
                  onChange={pick}
                  extra={older}
                  loading={L.loading.versions}
                />
                {sw.type !== 'vanilla' ? <Builds sw={sw} set={set} /> : null}
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                  {capsFor(sw).map(([c, s]) => (
                    <li
                      key={c}
                      className={cn('flex items-center gap-1.5', s === 'no' && 'text-muted-foreground')}
                    >
                      <CapIcon s={s} /> {c}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Versions on a line, oldest to newest; snapshots continue past a divider. A slider for the keyboard. */
/** `sparse` labels only the chosen dot and the ends, for narrow columns. */
export function Timeline({
  list,
  snaps,
  value,
  onChange,
  sparse,
  extra,
  loading,
}: {
  list: Ver[];
  snaps: Ver[];
  value: string;
  onChange: (v: string) => void;
  sparse?: boolean;
  /** shown at the end of the header (the "All versions" list) */
  extra?: React.ReactNode;
  loading?: boolean;
}) {
  const all = [...[...list].reverse(), ...[...snaps].reverse()];
  const i = Math.max(
    0,
    all.findIndex((v) => v.id === value),
  );
  const cur = all[i];
  if (!cur)
    return (
      <div className="text-muted-foreground flex h-[100px] items-center justify-center gap-2 rounded-xl border text-sm">
        {loading ? <Loader2 className="size-4 animate-spin" /> : null}
        {loading ? 'Loading versions…' : 'No versions listed for this software.'}
      </div>
    );
  const n = all.length;
  const x = (k: number) => (n === 1 ? 50 : 4 + (k / (n - 1)) * 92);
  const split = snaps.length ? (x(list.length - 1) + x(list.length)) / 2 : null;
  return (
    <div className="rounded-xl border px-4 pt-3 pb-4">
      <div className="mb-1 flex items-baseline gap-2 text-sm">
        <span className="font-medium">Version</span>
        <span className="font-mono">{cur.id}</span>
        <span className="text-muted-foreground text-xs">
          {cur.kind ?? 'Release'} · {cur.date}
          {cur.note ? ` · ${cur.note}` : ''}
        </span>
        {cur.experimental ? (
          <span className="text-warning ml-auto text-xs">Experimental: use a new world</span>
        ) : null}
        {extra ? <span className={cn('self-center', !cur.experimental && 'ml-auto')}>{extra}</span> : null}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Version"
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={i}
        aria-valuetext={cur.id}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          const j = Math.min(n - 1, Math.max(0, i + d));
          onChange(all[j]!.id);
        }}
        className="focus-visible:ring-ring/50 relative h-16 rounded-md outline-none focus-visible:ring-[3px]"
      >
        <span className="bg-border absolute top-6 right-[4%] left-[4%] h-px" />
        <span
          className="bg-brand absolute top-6 right-[4%] left-[4%] h-px origin-left transition-transform duration-200 ease-(--ease-out)"
          style={{ transform: `scaleX(${Math.max(0, (x(i) - 4) / 92)})` }}
        />
        {split !== null ? (
          <span className="absolute top-1 bottom-1 flex flex-col items-center" style={{ left: `${split}%` }}>
            <span className="border-warning/50 h-full border-l border-dashed" />
            <span className="text-warning absolute -top-1 left-1.5 text-[10px] whitespace-nowrap">
              snapshots →
            </span>
          </span>
        ) : null}
        {all.map((v, k) => {
          const on = k === i;
          return (
            <button
              key={v.id}
              type="button"
              tabIndex={-1}
              onClick={() => onChange(v.id)}
              aria-label={v.id}
              className="group absolute top-6 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${x(k)}%` }}
            >
              <span
                className={cn(
                  'block rounded-full border-2 transition-[transform,background-color,border-color] duration-150 ease-(--ease-out)',
                  v.experimental ? 'border-warning' : 'border-brand',
                  on
                    ? 'bg-background size-4 scale-110 ring-4 ring-brand/20'
                    : k < i
                      ? 'bg-brand size-2.5'
                      : 'bg-background size-2.5 group-hover:scale-125',
                )}
              />
              <span
                className={cn(
                  'absolute top-5 font-mono text-[11px] whitespace-nowrap transition-colors',
                  on ? 'text-foreground font-semibold' : 'text-muted-foreground group-hover:text-foreground',
                  sparse && !on && k !== 0 && k !== n - 1 && 'opacity-0 group-hover:opacity-100',
                  sparse && on && i > 0 && i < n - 1 && 'bg-background px-1',
                )}
              >
                {v.id}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Builds({ sw, set }: Pick<SoftwareProps, 'sw' | 'set'>) {
  const L = useSw();
  const loaders = sw.type === 'modded';
  // the newest few as chips, plus the chosen one when it is older
  const opts = L.BUILDS.slice(0, 5);
  if (sw.build && !opts.includes(sw.build)) opts.push(sw.build);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground mr-1 text-xs">{loaders ? 'Loader' : 'Build'}</span>
      {L.loading.builds && !opts.length ? (
        <Loader2 className="text-muted-foreground size-3.5 animate-spin" aria-label="Loading builds" />
      ) : null}
      {opts.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={sw.build === o}
          onClick={() => set({ build: o })}
          className={cn(
            'h-7 rounded-md border px-2.5 text-xs transition-colors',
            sw.build === o ? 'bg-accent border-foreground/30' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** The proxy and your servers. Lines are percentages over the box, so the diagram stretches with the dialog. */
export function Graph({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const net = useNet(sw, set);
  const nodes = [
    ...net.rows.map((r) => ({ key: r.s.id, kind: 'server' as const, r })),
    ...sw.outside.map((a) => ({ key: a, kind: 'outside' as const, a })),
    { key: '+', kind: 'add' as const },
  ];
  const n = nodes.length;
  const pos = (k: number) => {
    const t = n === 1 ? 0.5 : k / (n - 1);
    return { x: 9 + t * 82, y: 52 + Math.sin(Math.PI * t) * 26 };
  };
  const P = { x: 50, y: 13 };
  return (
    <div className="min-w-0 rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <span className="text-sm font-medium">Network</span>
        <span className="text-muted-foreground text-xs">
          Click a server to wire it in. Numbers are the order players are tried in.
        </span>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={sw.forwarding}
          onValueChange={(v) => v && set({ forwarding: v as Sw['forwarding'] })}
          aria-label="Player forwarding"
          className="ml-auto"
        >
          <ToggleGroupItem value="modern" disabled={sw.tile !== 'velocity'} className="h-7 px-2.5 text-xs">
            Modern
          </ToggleGroupItem>
          <ToggleGroupItem value="legacy" className="h-7 px-2.5 text-xs">
            Legacy
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {net.rows.length || net.hidden.length ? null : (
        <p className="text-muted-foreground border-b px-4 py-2 text-xs">
          {L.loading.network
            ? 'Loading this owner’s servers…'
            : 'This owner has no other Minecraft servers. Add an outside address below.'}
        </p>
      )}
      {/* on a phone the diagram keeps its width and scrolls sideways instead of piling servers up */}
      <div className="overflow-x-auto">
        <div className="relative h-[300px] min-w-[560px]">
          <svg
            className="pointer-events-none absolute inset-0 size-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {nodes.map((nd, k) => {
              if (nd.kind === 'add') return null;
              const on = nd.kind === 'outside' || nd.r.on;
              const p = pos(k);
              return (
                <line
                  key={nd.key}
                  x1={P.x}
                  y1={P.y + 6}
                  x2={p.x}
                  y2={p.y - 7}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={on ? 1.5 : 1}
                  strokeDasharray={on ? undefined : '4 4'}
                  className={cn('transition-[stroke] duration-200', on ? 'stroke-brand' : 'stroke-border')}
                />
              );
            })}
          </svg>
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${P.x}%`, top: `${P.y}%` }}
          >
            <div className="border-brand bg-card flex items-center gap-2 rounded-lg border px-3 py-1.5 shadow-sm">
              <Glyph kind="proxy" className="size-6 [&_svg]:size-3.5" />
              <span>
                <span className="block text-xs font-semibold">{name || 'network'}</span>
                <span className="text-muted-foreground block text-[10px]">Proxy</span>
              </span>
            </div>
          </div>
          {nodes.map((nd, k) => {
            const p = pos(k);
            const style = { left: `${p.x}%`, top: `${p.y}%` };
            if (nd.kind === 'add')
              return (
                <div key="+" className="absolute -translate-x-1/2 -translate-y-1/2" style={style}>
                  <AddServer hidden={net.hidden} onAdd={net.add}>
                    <button
                      type="button"
                      aria-label="Add a server"
                      className="text-muted-foreground hover:text-foreground hover:border-foreground/40 flex size-11 items-center justify-center rounded-full border border-dashed transition-colors disabled:opacity-40"
                    >
                      <Plus className="size-4" />
                    </button>
                  </AddServer>
                </div>
              );
            if (nd.kind === 'outside')
              return (
                <div key={nd.key} className="absolute -translate-x-1/2 -translate-y-1/2" style={style}>
                  <button
                    type="button"
                    onClick={() => net.removeOutside(nd.a)}
                    title="Click to remove"
                    className="bg-card hover:border-destructive/60 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors"
                  >
                    <Globe className="text-muted-foreground size-3.5" />
                    <span className="max-w-[110px] truncate font-mono text-[11px]">{nd.a}</span>
                  </button>
                </div>
              );
            const { s, on } = nd.r;
            const order = sw.connect.indexOf(s.id);
            const lobby = net.lobby === s.id;
            return (
              <div key={s.id} className="group absolute -translate-x-1/2 -translate-y-1/2" style={style}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => net.toggle(s.id)}
                  className={cn(
                    'relative flex flex-col items-center gap-0.5 rounded-lg border px-3 py-1.5 transition-[background-color,border-color,opacity,transform] duration-150 ease-(--ease-out) active:scale-[0.97]',
                    on
                      ? 'bg-card border-brand/60'
                      : 'bg-background border-dashed opacity-60 hover:opacity-100',
                  )}
                >
                  {on ? (
                    <span className="bg-brand text-background absolute -top-2 -left-2 flex size-5 items-center justify-center rounded-full text-[10px] font-bold">
                      {lobby ? <Home className="size-3" /> : order + 1}
                    </span>
                  ) : null}
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    {s.name}
                    <span
                      className={cn('size-1.5 rounded-full', s.up ? 'bg-success' : 'bg-muted-foreground')}
                    />
                  </span>
                  <span className="text-muted-foreground text-[10px]">{lobby ? 'Lobby' : s.software}</span>
                </button>
                {on && !lobby ? (
                  <button
                    type="button"
                    onClick={() => net.makeLobby(s.id)}
                    aria-label={`Make ${s.name} the lobby`}
                    className="bg-popover text-muted-foreground hover:text-foreground absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded border px-1.5 py-0.5 text-[10px] whitespace-nowrap opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                  >
                    Make lobby
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs">
        <OutsideAddress onAdd={net.addOutside} className="-ml-2" />
        <span className="text-muted-foreground ml-auto">On Create:</span>
        {autoSetup(sw).map(([a, b]) => (
          <span key={a} className="flex items-center gap-1" title={b}>
            <CapIcon s="yes" />
            {a.replace(/ in each server| to the internet|, shared with each server|, lobby first/, '')}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Packs({ sw, set }: Pick<SoftwareProps, 'sw' | 'set'>) {
  const L = useSw();
  if (!L.PRESETS.length)
    return (
      <p className="text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
        {L.loading.presets ? 'Loading presets…' : 'No presets in the marketplace yet.'}
      </p>
    );
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {L.PRESETS.map((x) => {
        const on = sw.modpack === x.id;
        return (
          <button
            key={x.id}
            type="button"
            aria-pressed={on}
            onClick={() => set({ modpack: x.id })}
            className={cn(
              'flex flex-col overflow-hidden rounded-xl border text-left transition-[border-color,transform] duration-150 ease-(--ease-out) active:scale-[0.98]',
              on ? 'border-brand ring-brand/30 ring-1' : 'hover:border-foreground/30',
            )}
          >
            <span className="bg-muted/50 flex h-20 items-center justify-center text-2xl font-bold tracking-tight">
              {x.name
                .split(/[\s:]+/)
                .filter((w) => /^[A-Z0-9]/.test(w))
                .slice(0, 3)
                .map((w) => w[0])
                .join('')}
            </span>
            <span className="p-2.5">
              <span className="block truncate text-sm font-medium">{x.name}</span>
              <span className="text-muted-foreground block truncate text-xs">
                {x.software} {x.version} · by {x.by}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

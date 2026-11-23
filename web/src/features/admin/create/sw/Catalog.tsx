// Software step, "Catalog" style: search-first. One field finds any software or preset; chips narrow the
// kind. The list is a listbox: arrow keys move the choice and the detail pane on the right follows at once. A proxy's
// detail is an ordered list of the servers it joins (first = lobby), reordered with the arrows on each row.
import { ArrowDown, ArrowUp, ChevronDown, Home, Loader2, Plus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '../../ui-shad/badge';
import { Button } from '../../ui-shad/button';
import { Checkbox } from '../../ui-shad/checkbox';
import { cn } from '../../ui-shad/cn';
import { Command, CommandGroup, CommandItem, CommandList } from '../../ui-shad/command';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui-shad/select';
import { Switch } from '../../ui-shad/switch';
import { ToggleGroup, ToggleGroupItem } from '../../ui-shad/toggle-group';
import { AddServer, CapIcon, capsFor, Glyph, OutsideAddress, useNet } from '../bits';
import { autoSetup, pickTile, type SoftwareProps, type Sw, type SwLists, type SwType, useSw } from '../model';

type Kind = 'all' | SwType | 'packs';
const CHIPS: [Kind, string][] = [
  ['all', 'All'],
  ['plugins', 'Plugins'],
  ['modded', 'Modded'],
  ['vanilla', 'Vanilla'],
  ['proxy', 'Proxy'],
  ['packs', 'Presets'],
];

interface Row {
  key: string;
  group: 'Software' | 'Presets';
  kind: SwType | 'preset';
  name: string;
  line: string;
  meta: string;
  apply: Partial<Sw>;
}

const rowsOf = (L: SwLists, sw: Sw): Row[] => [
  ...L.SW_TILES.map<Row>((t) => ({
    key: `sw:${t.id}`,
    group: 'Software',
    kind: t.type,
    name: t.name,
    line: t.line,
    meta: t.eol ? 'End of life' : sw.start === 'software' && sw.tile === t.id ? sw.version : '',
    apply: pickTile(t.id, L),
  })),
  ...L.PRESETS.map<Row>((p) => ({
    key: `pr:${p.id}`,
    group: 'Presets',
    kind: 'preset',
    name: p.name,
    line: `${p.summary || 'A ready-made setup'} · by ${p.by}`,
    meta: `${p.software} ${p.version}`,
    apply: { start: 'preset', modpack: p.id },
  })),
];

const keyOf = (sw: Sw) => (sw.start === 'software' ? `sw:${sw.tile}` : `pr:${sw.modpack}`);

export function Catalog({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const ROWS = rowsOf(L, sw);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return ROWS.filter(
      (r) =>
        (kind === 'all' ||
          (kind === 'packs' ? r.group !== 'Software' : r.group === 'Software' && r.kind === kind)) &&
        (!n || `${r.name} ${r.line} ${r.meta}`.toLowerCase().includes(n)),
    );
  }, [q, kind, ROWS]);
  const groups = [...new Set(rows.map((r) => r.group))];
  const current = keyOf(sw);
  const choose = (k: string) => {
    const r = ROWS.find((x) => x.key === k);
    if (r && k !== current) set(r.apply);
  };

  return (
    <div className="grid gap-3">
      <Command
        value={current}
        onValueChange={choose}
        shouldFilter={false}
        loop
        disablePointerSelection
        className="bg-transparent overflow-visible"
      >
        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // arrows from the field move the choice, like a combobox
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const i = rows.findIndex((r) => r.key === current);
                const j = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
                if (rows[j]) choose(rows[j].key);
              }
            }}
            placeholder="Paper, Fabric, Velocity, a preset…"
            aria-label="Find software"
            className="border-input bg-input/30 focus-visible:ring-ring/50 h-11 w-full rounded-lg border pr-3 pl-9 text-sm outline-none focus-visible:ring-[3px]"
          />
        </div>
        <ToggleGroup
          type="single"
          value={kind}
          onValueChange={(v) => v && setKind(v as Kind)}
          className="mt-2 flex-wrap justify-start gap-1"
          aria-label="Kind"
        >
          {CHIPS.map(([k, l]) => (
            <ToggleGroupItem
              key={k}
              value={k}
              className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-7 rounded-full! border px-3 text-xs"
            >
              {l}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="mt-3 grid min-h-0 gap-3 md:grid-cols-[280px_minmax(0,1fr)]">
          <CommandList className="max-h-[420px] rounded-lg border p-1">
            {groups.map((g) => (
              <CommandGroup key={g} heading={g}>
                {rows
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <CommandItem
                      key={r.key}
                      value={r.key}
                      onSelect={choose}
                      className="gap-2.5 py-2 data-[selected=true]:bg-accent"
                    >
                      <Glyph kind={r.kind} className="size-7" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="text-muted-foreground block truncate text-xs">{r.line}</span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 font-mono text-[11px]',
                          r.meta === 'End of life' ? 'text-destructive font-sans' : 'text-muted-foreground',
                        )}
                      >
                        {r.meta}
                      </span>
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
            {!rows.length ? (
              <p className="text-muted-foreground px-3 py-6 text-center text-sm">
                Nothing matches “{q}”.
                <br />
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => (setQ(''), setKind('all'))}
                >
                  Show everything
                </button>
              </p>
            ) : null}
          </CommandList>

          <div className="min-w-0 rounded-lg border p-4">
            <Detail sw={sw} set={set} name={name} />
          </div>
        </div>
      </Command>
    </div>
  );
}

function Detail({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  if (sw.start !== 'software') {
    const p = L.PRESETS.find((x) => x.id === sw.modpack);
    const facts = p
      ? [
          ['Software', p.software],
          ['Minecraft', p.version],
          ['By', p.by],
        ]
      : [];
    return (
      <div className="grid gap-4">
        <Head kind="preset" title={p?.name ?? 'Pick a preset'} line={p?.summary || 'A ready-made setup'} />
        <dl className="grid grid-cols-2 gap-2">
          {facts.map(([k, v]) => (
            <div key={k} className="rounded-md border px-3 py-2">
              <dt className="text-muted-foreground text-xs">{k}</dt>
              <dd className="text-sm font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs">Brings its software, plugins and configs.</p>
      </div>
    );
  }
  const tile = L.SW_TILES.find((t) => t.id === sw.tile) ?? L.SW_TILES[0]!;
  const loaders = tile.type === 'modded';
  const opts = L.BUILDS;
  const full = tile.type === 'proxy' || sw.channel === 'releases' ? L.RELEASES : L.SNAPSHOTS;
  // the newest dozen as chips, the chosen one too when older; the rest in "All versions"
  const list = full.slice(0, 12);
  const chosen = full.find((v) => v.id === sw.version);
  if (chosen && !list.includes(chosen)) list.push(chosen);
  return (
    <div className="grid gap-4">
      <Head
        kind={tile.type}
        title={tile.name}
        line={tile.line}
        badge={tile.eol ? 'End of life' : tile.tag}
        bad={tile.eol}
      />
      <section className="grid gap-2">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">Version</span>
          {tile.type !== 'proxy' ? (
            // biome-ignore lint/a11y/noLabelWithoutControl: the Radix switch inside is the control
            <label className="text-muted-foreground ml-auto flex items-center gap-2 text-xs">
              Snapshots
              <Switch
                checked={sw.channel === 'snapshots'}
                onCheckedChange={(on) =>
                  set({
                    channel: on ? 'snapshots' : 'releases',
                    version: (on ? L.SNAPSHOTS : L.RELEASES)[0]?.id ?? '',
                    build: '',
                  })
                }
              />
            </label>
          ) : null}
        </div>
        <div role="radiogroup" aria-label="Version" className="flex flex-wrap gap-1.5">
          {!list.length ? (
            <span className="text-muted-foreground flex items-center gap-2 text-xs">
              {L.loading.versions ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {L.loading.versions ? 'Loading versions…' : 'None listed.'}
            </span>
          ) : null}
          {list.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={sw.version === v.id}
              onClick={() => set({ version: v.id, build: '' })}
              title={`${v.kind ?? 'Release'} · ${v.date}`}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-mono text-xs transition-colors duration-100',
                sw.version === v.id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
                v.experimental && sw.version !== v.id && 'border-warning/40',
              )}
            >
              {v.experimental ? <span className="bg-warning size-1.5 rounded-full" /> : null}
              {v.id}
              {v.note ? <span className="font-sans text-[10px] opacity-70">{v.note}</span> : null}
            </button>
          ))}
          {full.length > list.length ? (
            <Select value={sw.version} onValueChange={(version) => set({ version, build: '' })}>
              <SelectTrigger size="sm" className="h-8 w-auto text-xs" aria-label="All versions">
                <span>All {full.length}</span>
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {full.map((v) => (
                  <SelectItem key={v.id} value={v.id} className="font-mono text-xs">
                    {v.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
        {sw.channel === 'snapshots' && tile.type !== 'proxy' ? (
          <p className="text-warning text-xs">
            Experimental. Use a new world: worlds opened here can’t go back to a release.
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground w-14 text-xs">
            {tile.type === 'vanilla' ? 'Jar' : loaders ? 'Loader' : 'Build'}
          </span>
          <Select value={sw.build || undefined} onValueChange={(build) => set({ build })}>
            <SelectTrigger size="sm" className="h-8 text-xs" aria-label={loaders ? 'Loader' : 'Build'}>
              <SelectValue placeholder={L.loading.builds ? 'Loading…' : 'None listed'} />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {opts.map((o) => (
                <SelectItem key={o} value={o} className="text-xs">
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </section>

      {tile.type === 'proxy' ? <Joins sw={sw} set={set} name={name} /> : null}

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-3 text-xs">
        {capsFor(sw).map(([c, s]) => (
          <li key={c} className={cn('flex items-center gap-1.5', s === 'no' && 'text-muted-foreground')}>
            <CapIcon s={s} /> {c}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Head({
  kind,
  title,
  line,
  badge,
  bad,
}: {
  kind: Parameters<typeof Glyph>[0]['kind'];
  title: string;
  line: string;
  badge?: string;
  bad?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <Glyph kind={kind} className="size-10 [&_svg]:size-5" />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="text-base font-semibold">{title}</h3>
          {badge ? (
            <Badge variant={bad ? 'destructive' : 'secondary'} className="h-5 text-[10px]">
              {badge}
            </Badge>
          ) : null}
        </div>
        <p className="text-muted-foreground text-sm">{line}</p>
      </div>
    </div>
  );
}

/** The proxy's servers as an ordered list: tick to join, arrows to reorder, the first ticked is where players land. */
function Joins({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const net = useNet(sw, set);
  const [why, setWhy] = useState(false);
  const vel = sw.tile === 'velocity';
  return (
    <section className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Joins</span>
        <span className="text-muted-foreground text-xs">
          Players connect to <span className="text-foreground font-medium">{name || 'the proxy'}</span>, then
          land on the first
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
          <ToggleGroupItem value="modern" disabled={!vel} className="h-7 px-2.5 text-xs">
            Modern
          </ToggleGroupItem>
          <ToggleGroupItem value="legacy" className="h-7 px-2.5 text-xs">
            Legacy
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {net.rows.length || net.hidden.length ? null : (
        <p className="text-muted-foreground text-xs">
          {L.loading.network
            ? 'Loading this owner’s servers…'
            : 'This owner has no other Minecraft servers. Add an outside address.'}
        </p>
      )}
      <ol className="divide-y overflow-hidden rounded-md border empty:hidden">
        {net.rows.map(({ s, on }) => {
          const i = sw.connect.indexOf(s.id);
          return (
            <li
              key={s.id}
              className={cn('flex items-center gap-2.5 px-2.5 py-2 text-sm', !on && 'text-muted-foreground')}
            >
              <span className="text-muted-foreground w-4 text-center font-mono text-xs tabular-nums">
                {on ? i + 1 : ''}
              </span>
              <Checkbox checked={on} onCheckedChange={() => net.toggle(s.id)} aria-label={`Join ${s.name}`} />
              <span className="font-medium">{s.name}</span>
              <span
                className={cn('size-1.5 rounded-full', s.up ? 'bg-success' : 'bg-muted-foreground')}
                title={s.up ? 'Running' : 'Stopped'}
              />
              {net.lobby === s.id ? (
                <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[10px]">
                  <Home className="size-2.5" /> Lobby
                </Badge>
              ) : null}
              <span className="text-muted-foreground ml-auto hidden text-xs sm:inline">{s.software}</span>
              {on ? (
                <span className="flex">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-6"
                    aria-label={`Move ${s.name} up`}
                    disabled={i === 0}
                    onClick={() => net.move(s.id, -1)}
                  >
                    <ArrowUp className="size-3" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-6"
                    aria-label={`Move ${s.name} down`}
                    disabled={i === sw.connect.length - 1}
                    onClick={() => net.move(s.id, 1)}
                  >
                    <ArrowDown className="size-3" />
                  </Button>
                </span>
              ) : (
                <span className="w-12" />
              )}
            </li>
          );
        })}
        {sw.outside.map((a) => (
          <li key={a} className="flex items-center gap-2.5 px-2.5 py-2 text-sm">
            <span className="w-4" />
            <span className="font-mono text-xs">{a}</span>
            <span className="text-muted-foreground text-xs">outside this panel</span>
            <Button
              size="icon"
              variant="ghost"
              className="ml-auto size-6"
              aria-label={`Remove ${a}`}
              onClick={() => net.removeOutside(a)}
            >
              <X className="size-3" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-1">
        <AddServer hidden={net.hidden} onAdd={net.add}>
          <Button size="sm" variant="ghost" className="h-7 text-xs">
            <Plus className="size-3.5" /> Add a server
          </Button>
        </AddServer>
        <OutsideAddress onAdd={net.addOutside} />
        <button
          type="button"
          onClick={() => setWhy(!why)}
          aria-expanded={why}
          className="text-muted-foreground hover:text-foreground ml-auto flex items-center gap-1 text-xs"
        >
          {autoSetup(sw).length} things set up for you
          <ChevronDown
            className={cn(
              'size-3.5 transition-transform duration-200 ease-(--ease-out)',
              why && 'rotate-180',
            )}
          />
        </button>
      </div>
      {why ? (
        <ul className="anim-step bg-muted/30 grid gap-1.5 rounded-md p-3 text-xs">
          {autoSetup(sw).map(([a, b]) => (
            <li key={a}>
              <span className="block">{a}</span>
              <span className="text-muted-foreground">{b}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

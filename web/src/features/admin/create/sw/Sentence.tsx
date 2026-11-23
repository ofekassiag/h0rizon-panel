// Software step, "Sentence" style: one line of prose in the wizard's 520px column. A kind switch,
// then the whole choice read as a sentence ("Run Paper 1.21.4 on build #232"). Each bold word is a button that opens
// its options. A proxy reads "in front of survival and creative, players land on survival", with the route drawn below.
import { ArrowRight, Check, ChevronDown, Home, Loader2, MoreHorizontal, Plus, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Badge } from '../../ui-shad/badge';
import { Button } from '../../ui-shad/button';
import { Checkbox } from '../../ui-shad/checkbox';
import { cn } from '../../ui-shad/cn';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui-shad/popover';
import { Tabs, TabsList, TabsTrigger } from '../../ui-shad/tabs';
import { AddServer, CapIcon, capsFor, Glyph, OutsideAddress, useNet } from '../bits';
import {
  autoSetup,
  pickTile,
  pickType,
  type SoftwareProps,
  type Sw,
  type SwType,
  useSw,
  versionsFor,
} from '../model';

/** A word in the sentence that opens its options. */
/** `after` (punctuation) stays on the word's line instead of wrapping on its own. */
function Token({ after, ...p }: TokenProps & { after?: string }) {
  if (!after) return <TokenWord {...p} />;
  return (
    <span className="whitespace-nowrap">
      <TokenWord {...p} />
      {after}
    </span>
  );
}
type TokenProps = {
  children: ReactNode;
  label: string;
  width?: string;
  content: (close: () => void) => ReactNode;
};
function TokenWord({ children, label, width = 'w-60', content }: TokenProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'decoration-muted-foreground/60 hover:decoration-foreground inline rounded-sm font-semibold underline decoration-dashed decoration-1 underline-offset-[6px]',
            'transition-[text-decoration-color,background-color] duration-150 outline-none focus-visible:bg-accent data-[state=open]:decoration-brand data-[state=open]:decoration-solid',
          )}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn('p-1.5', width)}>
        {content(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

function Opt({
  on,
  onClick,
  children,
  sub,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent',
        on && 'bg-accent',
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block">{children}</span>
        {sub ? <span className="text-muted-foreground block text-xs">{sub}</span> : null}
      </span>
      <Check className={cn('size-4 shrink-0', on ? 'opacity-100' : 'opacity-0')} />
    </button>
  );
}

const KINDS: [SwType, string][] = [
  ['plugins', 'Plugins'],
  ['modded', 'Modded'],
  ['vanilla', 'Vanilla'],
  ['proxy', 'Proxy'],
];

export function Sentence({ sw, set, name }: SoftwareProps) {
  const L = useSw();
  const { SW_TILES, RELEASES, SNAPSHOTS, BUILDS, PRESETS } = L;
  const tile = SW_TILES.find((t) => t.id === sw.tile) ?? SW_TILES[0]!;
  const net = useNet(sw, set);
  const isSw = sw.start === 'software';
  const [more, setMore] = useState(false);
  const loaders = sw.type === 'modded';
  const opts = BUILDS;
  const wait = <Loader2 className="text-muted-foreground inline size-4 animate-spin" aria-label="Loading" />;
  const joined = net.rows.filter((r) => r.on).map((r) => r.s);
  const list = (xs: string[]) =>
    xs.length <= 1 ? (xs[0] ?? 'nothing') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

  const swToken = (
    <Token
      label="Software"
      content={(close) =>
        SW_TILES.filter((t) => t.type === sw.type).map((t) => (
          <Opt
            key={t.id}
            on={sw.tile === t.id}
            sub={t.eol ? <span className="text-destructive">End of life</span> : t.line}
            onClick={() => (set(pickTile(t.id, L)), close())}
          >
            {t.name}
          </Opt>
        ))
      }
    >
      {tile.name}
    </Token>
  );
  const verToken = (
    <Token
      label="Version"
      width="w-64"
      content={(close) => (
        <>
          {sw.type !== 'proxy' ? (
            <Tabs
              value={sw.channel}
              onValueChange={(c) =>
                set({
                  channel: c as Sw['channel'],
                  version: (c === 'releases' ? RELEASES : SNAPSHOTS)[0]?.id ?? '',
                  build: '',
                })
              }
              className="mb-1"
            >
              <TabsList className="h-8 w-full">
                <TabsTrigger value="releases" className="text-xs">
                  Releases
                </TabsTrigger>
                <TabsTrigger value="snapshots" className="text-xs">
                  Snapshots
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
          <div className="max-h-60 overflow-y-auto">
            {versionsFor(sw, L).length ? null : (
              <p className="text-muted-foreground px-2 py-1.5 text-sm">
                {L.loading.versions ? 'Loading…' : 'None listed.'}
              </p>
            )}
            {versionsFor(sw, L).map((v) => (
              <Opt
                key={v.id}
                on={sw.version === v.id}
                sub={`${v.kind ?? 'Release'} · ${v.date}`}
                onClick={() => (set({ version: v.id, build: '' }), close())}
              >
                <span className="font-mono">{v.id}</span>
                {v.note ? <span className="text-muted-foreground ml-2 text-xs">{v.note}</span> : null}
                {v.experimental ? <span className="text-warning ml-2 text-xs">Experimental</span> : null}
              </Opt>
            ))}
          </div>
        </>
      )}
    >
      {sw.version ? <span className="font-mono">{sw.version}</span> : wait}
    </Token>
  );
  const buildToken = (
    <Token
      label={loaders ? 'Loader' : 'Build'}
      content={(close) => (
        <div className="max-h-60 overflow-y-auto">
          {opts.map((o) => (
            <Opt key={o} on={sw.build === o} onClick={() => (set({ build: o }), close())}>
              {o}
            </Opt>
          ))}
        </div>
      )}
    >
      {sw.build ? sw.build.split(' · ')[0] : wait}
    </Token>
  );

  let sentence: ReactNode;
  if (sw.start === 'preset') {
    const p = PRESETS.find((x) => x.id === sw.modpack);
    sentence = (
      <>
        Install{' '}
        <Token
          after={p ? ':' : '.'}
          label="Preset"
          width="w-72"
          content={(close) => (
            <div className="max-h-72 overflow-y-auto">
              {PRESETS.length ? null : (
                <p className="text-muted-foreground px-2 py-1.5 text-sm">
                  {L.loading.presets ? 'Loading…' : 'No presets in the marketplace yet.'}
                </p>
              )}
              {PRESETS.map((x) => (
                <Opt
                  key={x.id}
                  on={sw.modpack === x.id}
                  sub={`${x.software} ${x.version} · by ${x.by}`}
                  onClick={() => (set({ modpack: x.id }), close())}
                >
                  {x.name}
                </Opt>
              ))}
            </div>
          )}
        >
          {p?.name ?? 'a preset'}
        </Token>
        {p ? ` ${p.software} ${p.version} with its plugins and their configs.` : ''}
      </>
    );
  } else if (sw.type === 'proxy') {
    sentence = (
      <>
        Run {swToken} {verToken} in front of{' '}
        <Token
          after="."
          label="Servers it joins"
          width="w-72"
          content={() => (
            <div className="grid gap-0.5">
              {net.rows.length || net.hidden.length ? null : (
                <p className="text-muted-foreground px-2 py-1.5 text-sm">
                  {L.loading.network ? 'Loading…' : 'This owner has no other Minecraft servers.'}
                </p>
              )}
              {net.rows.map(({ s, on }) => (
                // biome-ignore lint/a11y/noLabelWithoutControl: the Radix checkbox inside is the control
                <label
                  key={s.id}
                  className="hover:bg-accent flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm"
                >
                  <Checkbox checked={on} onCheckedChange={() => net.toggle(s.id)} />
                  {s.name}
                  <span
                    className={cn('size-1.5 rounded-full', s.up ? 'bg-success' : 'bg-muted-foreground')}
                  />
                  <span className="text-muted-foreground ml-auto text-xs">{s.software}</span>
                </label>
              ))}
              <div className="mt-1 flex flex-wrap items-center gap-1 border-t pt-1.5">
                <AddServer hidden={net.hidden} onAdd={net.add}>
                  <Button size="sm" variant="ghost" className="h-7 text-xs">
                    <Plus className="size-3.5" /> Add a server
                  </Button>
                </AddServer>
                <OutsideAddress onAdd={net.addOutside} />
              </div>
            </div>
          )}
        >
          {list([...joined.map((s) => s.name), ...sw.outside])}
        </Token>{' '}
        Players land on{' '}
        <Token
          after=","
          label="Lobby"
          content={(close) =>
            joined.map((s) => (
              <Opt
                key={s.id}
                on={net.lobby === s.id}
                sub={s.software}
                onClick={() => (net.makeLobby(s.id), close())}
              >
                {s.name}
              </Opt>
            ))
          }
        >
          {joined[0]?.name ?? 'no server yet'}
        </Token>{' '}
        with{' '}
        <Token
          label="Forwarding"
          width="w-64"
          content={(close) => (
            <>
              <Opt
                on={sw.forwarding === 'modern'}
                sub={sw.tile === 'velocity' ? 'Secure. Paper 1.13+ servers.' : 'Velocity only'}
                onClick={() => sw.tile === 'velocity' && (set({ forwarding: 'modern' }), close())}
              >
                modern
              </Opt>
              <Opt
                on={sw.forwarding === 'legacy'}
                sub="BungeeCord style. Older servers."
                onClick={() => (set({ forwarding: 'legacy' }), close())}
              >
                legacy
              </Opt>
            </>
          )}
        >
          {sw.forwarding}
        </Token>{' '}
        forwarding.
      </>
    );
  } else {
    sentence = (
      <>
        Run {swToken} {verToken}
        {sw.type === 'vanilla' ? (
          <>, straight from Mojang.</>
        ) : (
          <>
            {' '}
            on {loaders ? 'loader' : 'build'} <span className="whitespace-nowrap">{buildToken}.</span>
          </>
        )}
      </>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-1 rounded-lg border p-1" role="radiogroup" aria-label="Kind">
        <div className="relative flex flex-1">
          {/* one pill slides under the picked kind; it fades out while a preset is the start */}
          <span
            aria-hidden="true"
            className="bg-primary absolute inset-y-0 left-0 rounded-md transition-[transform,opacity] duration-200 ease-(--ease-in-out) motion-reduce:transition-opacity"
            style={{
              width: `${100 / KINDS.length}%`,
              transform: `translateX(${
                Math.max(
                  0,
                  KINDS.findIndex(([k]) => k === sw.type),
                ) * 100
              }%)`,
              opacity: isSw ? 1 : 0,
            }}
          />
          {KINDS.map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={isSw && sw.type === k}
              onClick={() => set(pickType(k, L))}
              className={cn(
                'relative h-8 flex-1 rounded-md text-sm transition-colors duration-200',
                isSw && sw.type === k
                  ? 'text-primary-foreground font-medium'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <Popover open={more} onOpenChange={setMore}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Other ways to start"
              className={cn(
                'flex h-8 items-center gap-1 rounded-md px-2.5 text-sm transition-colors',
                !isSw
                  ? 'bg-primary text-primary-foreground font-medium'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {!isSw ? 'Preset' : <MoreHorizontal className="size-4" />}
              <ChevronDown className="size-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60 p-1.5">
            {([['preset', 'A preset', 'Someone’s ready-made setup from the marketplace']] as const).map(
              ([id, n, l]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => (set({ start: id, modpack: PRESETS[0]?.id ?? '' }), setMore(false))}
                  className="hover:bg-accent flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left"
                >
                  <Glyph kind={id} className="size-7" />
                  <span>
                    <span className="block text-sm">{n}</span>
                    <span className="text-muted-foreground block text-xs">{l}</span>
                  </span>
                </button>
              ),
            )}
          </PopoverContent>
        </Popover>
      </div>

      <p
        key={`${sw.start}-${sw.type}`}
        className="anim-step text-xl leading-[1.9] tracking-tight text-balance"
      >
        {sentence}
      </p>

      {isSw && sw.channel === 'snapshots' && sw.type !== 'proxy' ? (
        <p className="text-warning -mt-2 text-xs">
          An experimental snapshot. Use a new world: it can’t go back to a release.
        </p>
      ) : null}
      {isSw && tile.eol ? (
        <p className="text-destructive -mt-2 text-xs">
          Waterfall is no longer updated. Velocity is its successor.
        </p>
      ) : null}

      {isSw && sw.type === 'proxy' ? (
        <div className="grid gap-3">
          {/* the route a player takes: the address, then the lobby, then the rest by /server */}
          <div className="bg-muted/30 flex flex-wrap items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs">
            <span className="font-medium">{name || 'The proxy'}</span>
            <ArrowRight className="text-muted-foreground size-3.5" />
            {joined.length ? (
              joined.map((s, i) => (
                <span key={s.id} className="flex items-center gap-1.5">
                  {i === 1 ? <span className="text-muted-foreground">then /server</span> : null}
                  <Badge variant={i === 0 ? 'default' : 'outline'} className="h-6 gap-1">
                    {i === 0 ? <Home className="size-3" /> : null}
                    {s.name}
                  </Badge>
                </span>
              ))
            ) : (
              <span className="text-destructive">tick at least one server</span>
            )}
            {sw.outside.map((a) => (
              <Badge key={a} variant="outline" className="h-6 gap-1 font-mono">
                {a}
                <button type="button" aria-label={`Remove ${a}`} onClick={() => net.removeOutside(a)}>
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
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
      ) : isSw ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
          {capsFor(sw).map(([c, s]) => (
            <li key={c} className={cn('flex items-center gap-1.5', s === 'no' && 'text-muted-foreground')}>
              <CapIcon s={s} /> {c}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Words with a dashed line are choices. Click one to change it.
      </p>
    </div>
  );
}

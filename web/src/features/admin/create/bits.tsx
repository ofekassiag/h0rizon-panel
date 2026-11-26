// Small parts the software step uses: type colours and icons, the proxy's server bookkeeping, the
// "add a server" picker and the outside-address field. The styles differ in layout and interaction, not in these.
import { AlertTriangle, Box, Check, Globe, Home, Layers, Plug, Plus, Store, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../ui-shad/command';
import { Input } from '../ui-shad/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui-shad/popover';
import { CAPS, type NetServer, type Sw, type SwSet, type SwType, useSw } from './model';

export const TINT: Record<SwType | 'preset', string> = {
  plugins: 'bg-sky-500/15 text-sky-300',
  modded: 'bg-amber-500/15 text-amber-300',
  vanilla: 'bg-emerald-500/15 text-emerald-300',
  proxy: 'bg-violet-500/15 text-violet-300',
  preset: 'bg-pink-500/15 text-pink-300',
};
export const ICON: Record<keyof typeof TINT, ReactNode> = {
  plugins: <Plug />,
  modded: <Box />,
  vanilla: <Home />,
  proxy: <Layers />,
  preset: <Store />,
};
export function Glyph({ kind, className }: { kind: keyof typeof TINT; className?: string }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md [&_svg]:size-4',
        TINT[kind],
        className,
      )}
    >
      {ICON[kind]}
    </span>
  );
}

export function CapIcon({ s }: { s: 'yes' | 'warn' | 'no' }) {
  return s === 'yes' ? (
    <Check className="text-success size-3.5 shrink-0" />
  ) : s === 'warn' ? (
    <AlertTriangle className="text-warning size-3.5 shrink-0" />
  ) : (
    <X className="text-destructive size-3.5 shrink-0" />
  );
}
export const capsFor = (sw: Sw) => {
  const c = [...CAPS[sw.type]];
  if (sw.channel === 'snapshots' && sw.type !== 'proxy')
    c.splice(2, 0, ['Players must join on the same snapshot', 'warn']);
  return c;
};

/** Proxy bookkeeping: connected servers in try order (first = lobby), then the shown but unticked ones. */
export function useNet(sw: Sw, set: SwSet) {
  const { NETWORK } = useSw();
  const byId = (id: string) => NETWORK.find((n) => n.id === id);
  const pair = (id: string, on: boolean) => {
    const s = byId(id);
    return s ? [{ s, on }] : [];
  };
  const rows = [
    ...sw.connect.filter((id) => sw.shown.includes(id)).flatMap((id) => pair(id, true)),
    ...sw.shown.filter((id) => !sw.connect.includes(id)).flatMap((id) => pair(id, false)),
  ];
  return {
    rows,
    hidden: NETWORK.filter((n) => !sw.shown.includes(n.id)),
    lobby: sw.connect[0],
    toggle: (id: string) =>
      set({ connect: sw.connect.includes(id) ? sw.connect.filter((x) => x !== id) : [...sw.connect, id] }),
    makeLobby: (id: string) => set({ connect: [id, ...sw.connect.filter((x) => x !== id)] }),
    move: (id: string, by: number) => {
      const l = [...sw.connect];
      const i = l.indexOf(id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= l.length) return;
      [l[i], l[j]] = [l[j]!, l[i]!];
      set({ connect: l });
    },
    moveTo: (id: string, before: string) => {
      const l = sw.connect.filter((x) => x !== id);
      l.splice(l.indexOf(before), 0, id);
      set({ connect: l });
    },
    add: (id: string) => set({ shown: [...sw.shown, id], connect: [...sw.connect, id] }),
    addOutside: (a: string) => !sw.outside.includes(a) && set({ outside: [...sw.outside, a] }),
    removeOutside: (a: string) => set({ outside: sw.outside.filter((x) => x !== a) }),
  };
}

export function AddServer({
  hidden,
  onAdd,
  children,
}: {
  hidden: NetServer[];
  onAdd: (id: string) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={!hidden.length}>
        {children}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Your other servers" />
          <CommandList>
            <CommandEmpty>No other servers of this owner.</CommandEmpty>
            <CommandGroup>
              {hidden.map((n) => (
                <CommandItem
                  key={n.id}
                  value={n.name}
                  onSelect={() => {
                    onAdd(n.id);
                    setOpen(false);
                  }}
                >
                  <span
                    className={cn('size-1.5 rounded-full', n.up ? 'bg-success' : 'bg-muted-foreground')}
                  />
                  {n.name}
                  <span className="text-muted-foreground ml-auto text-xs">{n.software}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** "Add an outside address": a button that turns into a field. */
export function OutsideAddress({ onAdd, className }: { onAdd: (a: string) => void; className?: string }) {
  const [on, setOn] = useState(false);
  const [v, setV] = useState('');
  // the button opens into the field by unclipping from where it stood; closing brings the button back softly
  const [was, setWas] = useState(false);
  if (!on)
    return (
      <Button
        size="sm"
        variant="ghost"
        className={cn('h-7 text-xs', was && 'h0-pill-in', className)}
        onClick={() => {
          setOn(true);
          setWas(true);
        }}
      >
        <Globe className="size-3.5" /> Outside address
      </Button>
    );
  return (
    <form
      className={cn('h0-unclip flex items-center gap-1.5', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOn(false);
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (v.trim()) onAdd(v.trim());
        setV('');
        setOn(false);
      }}
    >
      <Input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder="mc.friend.net:25565"
        aria-label="Outside address"
        className="h-7 w-48 min-w-0 shrink font-mono text-xs"
      />
      <Button type="submit" size="sm" className="h-7 text-xs" disabled={!v.trim()}>
        Add
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-xs"
        onClick={() => setOn(false)}
      >
        <X className="size-3.5" />
      </Button>
    </form>
  );
}

export const plusIcon = <Plus className="size-3.5" />;

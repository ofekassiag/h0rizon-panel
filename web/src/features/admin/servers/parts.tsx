// Small parts shared by the table and the sheet: the server logo, the software label and jar icon, the owner
// hover card and a DS MenuEntry list drawn as shadcn menu items.
import type { AdminServer } from '@h0/core/api/types';
import { hue } from '@h0/core/hue';
import { softwareLogo } from '@h0/core/logos';
import type { McType } from '@h0/core/mcjars';
import { serverTypeLabel } from '@h0/core/minecraft/software';
import type { IconName, MenuEntry } from '@h0/ds';
import {
  ArrowRight,
  Ban,
  Copy,
  ExternalLink,
  Gauge,
  Layers,
  Lock,
  type LucideIcon,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { type ComponentType, useState } from 'react';
import { ini } from '../serverFleet';
import { Avatar, AvatarFallback } from '../ui-shad/avatar';
import { cn } from '../ui-shad/cn';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '../ui-shad/hover-card';
import { type FleetStatus, iconUrl } from './data';

/** The server's own Minecraft icon when the extension has one, else a coloured monogram. */
export function ServerLogo({ s, hasIcon, size = 32 }: { s: AdminServer; hasIcon: boolean; size?: number }) {
  const [broken, setBroken] = useState(false);
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.22) };
  if (hasIcon && !broken)
    return (
      <img
        src={iconUrl(s.uuid)}
        alt=""
        style={{ ...box, imageRendering: 'pixelated' }}
        className="shrink-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)]"
        onError={() => setBroken(true)}
      />
    );
  return (
    <span
      aria-hidden
      style={{ ...box, background: `oklch(0.42 0.11 ${hue(s.name)})`, fontSize: Math.round(size * 0.36) }}
      className="flex shrink-0 items-center justify-center font-bold text-white"
    >
      {ini(s.name)}
    </span>
  );
}

/** "Paper 1.21.4" from the game's own answer when running, else the egg's name ("Paper", "Minecraft"). */
export function softwareLabel(s: AdminServer, st: FleetStatus | undefined): string {
  const v = st?.reachable && st.version ? plain(st.version) : '';
  return v || serverTypeLabel(s.egg.name);
}

/** The game's text without its § colour and style codes ("§c§lMAINTENANCE" → "MAINTENANCE"; the hex form §x§r§r§g§g§b§b
 * is a run of the same codes), spaces collapsed. Plugins rewrite the version to such text; the panel passes it through. */
function plain(t: string): string {
  return t
    .replace(/§[0-9a-fk-orx]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The software's logo for a label ("Paper 1.21.4" → /logos/paper.png), bundled with the app so no request leaves the
 * panel. A bare Minecraft version ("1.21.4", what vanilla answers a ping with) or the plain Minecraft server type
 * gets the vanilla logo; a name we don't bundle falls back to the MCJars type's icon, else none.
 */
export function jarIcon(label: string, types: McType[] | undefined): string | null {
  const w = label.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!w) return null;
  const bundled = softwareLogo(w);
  if (bundled) return bundled;
  if (/^\d+\.\d+/.test(w)) return softwareLogo('vanilla');
  const t = types?.find((x) => x.slug === w || x.name.toLowerCase() === w);
  return t?.icon ?? null;
}

export function OwnerCard({ owner, count }: { owner: AdminServer['owner']; count: number }) {
  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className="inline-flex max-w-full items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Avatar className="size-5">
            <AvatarFallback className="text-[9.5px] text-foreground/80">{ini(owner.username)}</AvatarFallback>
          </Avatar>
          <span className="truncate">{owner.username}</span>
        </button>
      </HoverCardTrigger>
      <HoverCardContent className="w-64">
        <div className="flex items-center gap-3">
          <Avatar className="size-9">
            <AvatarFallback className="text-foreground/80">{ini(owner.username)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-semibold">{owner.username}</p>
            <p className="truncate text-muted-foreground text-xs">{owner.email}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{count === 1 ? '1 server' : `${count} servers`}</span>
          <a href={`/manage/users/${owner.uuid}`} className="font-medium underline-offset-4 hover:underline">
            Open user
          </a>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

const ICONS: Partial<Record<IconName, LucideIcon>> = {
  gauge: Gauge,
  out: ExternalLink,
  play: Play,
  refresh: RotateCcw,
  stop: Square,
  x: X,
  lock: Lock,
  arrr: ArrowRight,
  layers: Layers,
  trash: Trash2,
  copy: Copy,
  ban: Ban,
} as Partial<Record<IconName, LucideIcon>>;

type ItemProps = {
  variant?: 'default' | 'destructive';
  onSelect?: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
};

/** A DS menu (row menu, bulk power) drawn with a shadcn Item, Label and Separator of either menu kind. */
export function MenuItems({
  entries,
  Item,
  Label,
  Separator,
}: {
  entries: MenuEntry[];
  Item: ComponentType<ItemProps>;
  Label: ComponentType<{ children?: React.ReactNode; className?: string }>;
  Separator: ComponentType<object>;
}) {
  return (
    <>
      {entries.map((e, i) => {
        const key = `${i}-${'label' in e ? e.label : e.kind}`;
        if (e.kind === 'separator') return <Separator key={key} />;
        if (e.kind === 'label') return <Label key={key}>{e.label}</Label>;
        if (e.kind !== undefined && e.kind !== 'item') return null;
        const I = e.icon ? ICONS[e.icon] : undefined;
        return (
          <Item
            key={key}
            variant={e.danger ? 'destructive' : 'default'}
            disabled={e.disabled}
            onSelect={e.onSelect}
          >
            {I ? <I aria-hidden /> : <span className="size-4" />}
            {e.label}
          </Item>
        );
      })}
    </>
  );
}

export const mono = 'font-mono text-[11px] text-muted-foreground';
export const cellMuted = cn('text-muted-foreground');

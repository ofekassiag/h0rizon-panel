// Shared parts of the "Console + Storefront" Marketplace (D-046, tools/prototypes/market/fused.html): the pixel
// mosaic, item icons, verdict chips, "runs on" loader logos and Minecraft version ranges. Styles in market.css.
import { softwareLogo } from '@h0/core/logos';
import { httpsOnly, type Listing } from '@h0/core/marketCatalog';
import { hueOf, type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { Icon, type IconName } from '@h0/ds';
import { type ComponentPropsWithoutRef, type ReactNode, useMemo, useState } from 'react';

/** A small seeded random generator, so one item always draws the same mosaic. */
function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** A Minecraft-like pixel backdrop in the item's hue (the prototype's hero and banner). */
export function Mosaic({ seed, cols = 40, rows = 12 }: { seed: string; cols?: number; rows?: number }) {
  const cells = useMemo(() => {
    const r = rng(seed);
    const h = hueOf(seed);
    const out: { x: number; y: number; f: string }[] = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const hh = (h + Math.round((r() - 0.5) * 40) + 360) % 360;
        const l = 8 + Math.round(r() * 20);
        out.push({ x, y, f: `hsl(${hh} ${30 + Math.round(r() * 25)}% ${l}%)` });
      }
    return out;
  }, [seed, cols, rows]);
  return (
    <svg
      className="mf-mosaic"
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1.02} height={1.02} fill={c.f} />
      ))}
    </svg>
  );
}

/** Remote covers and icons can disappear after a catalog response has been cached. */
export function MarketImage({
  fallback,
  src,
  alt = '',
  onError,
  ...props
}: ComponentPropsWithoutRef<'img'> & { fallback?: ReactNode }) {
  const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
  if (!src || failedSrc === src) {
    return (
      fallback ??
      (alt ? (
        <span role="img" aria-label={alt}>
          {alt}
        </span>
      ) : null)
    );
  }
  return (
    <img
      {...props}
      src={src}
      alt={alt}
      onError={(event) => {
        setFailedSrc(src);
        onError?.(event);
      }}
    />
  );
}

/** An item's icon, or a coloured square with a fallback icon. */
export function ItemIcon({
  title,
  url,
  icon = 'plug',
  size,
}: {
  title: string;
  url?: string | null;
  icon?: IconName;
  size?: 'sm' | 'lg';
}) {
  const img = httpsOnly(url);
  return (
    <span className={`mf-ico${size ? ` ${size}` : ''}`} style={{ ['--h' as string]: hueOf(title) }}>
      <MarketImage
        src={img ?? undefined}
        alt=""
        loading="lazy"
        fallback={<Icon name={icon} size={size === 'sm' ? 16 : 24} />}
      />
    </span>
  );
}

/** The verdict chip: Works / Installed / Needs … / Not on … */
export function Verdict({ v, installed }: { v: QuickCompat; installed?: boolean }) {
  if (installed)
    return (
      <span className="mf-chip in">
        <Icon name="check" size={12} />
        Installed
      </span>
    );
  if (v.unchecked) return null;
  return (
    <span className={`mf-chip ${v.tone}`} title={v.text}>
      <Icon name={v.tone === 'ok' ? 'check' : v.tone === 'no' ? 'x' : 'help'} size={12} />
      {v.tone === 'ok' ? 'Works' : v.text}
    </span>
  );
}

const LOADER_IDS = [
  'paper',
  'purpur',
  'folia',
  'spigot',
  'bukkit',
  'velocity',
  'bungeecord',
  'waterfall',
  'fabric',
  'quilt',
  'forge',
  'neoforge',
];

/** Loader tags on a listing, in a fixed order. */
export const loadersOf = (l: Listing) => LOADER_IDS.filter((x) => (l.categories ?? []).includes(x));

/** "Runs on": up to four loader logos, then +n. */
export function RunsOn({ l }: { l: Listing }) {
  const ids = loadersOf(l);
  if (!ids.length) return <span className="mf-runs">Any</span>;
  return (
    <span className="mf-runs" title={ids.map(softwareName).join(', ')}>
      {ids.slice(0, 4).map((id) => {
        const src = softwareLogo(id);
        return src ? <img key={id} src={src} alt="" width={18} height={18} loading="lazy" /> : null;
      })}
      {ids.length > 4 ? <span>+{ids.length - 4}</span> : null}
      <span className="h0-sr">{ids.map(softwareName).join(', ')}</span>
    </span>
  );
}

/** Compares two Minecraft version ids (1.20.4 < 1.21 < 26.1); snapshots and odd ids sort last. */
export function cmpMc(a: string, b: string) {
  const pa = a.split('.').map((x) => Number.parseInt(x, 10));
  const pb = b.split('.').map((x) => Number.parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** "1.16.5–26.3" from a listing's game versions (releases only). */
export function mcRange(versions: string[] | undefined): string {
  const rel = (versions ?? []).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort(cmpMc);
  if (!rel.length) return '—';
  const lo = rel[0] as string;
  const hi = rel[rel.length - 1] as string;
  return lo === hi ? lo : `${lo}–${hi}`;
}

/** The kinds of add-on, with their icon and the tile's colour. */
export const KIND_LOOK: Record<string, { icon: IconName; color: string }> = {
  plugin: { icon: 'plug', color: 'var(--warn)' },
  mod: { icon: 'box', color: 'var(--ok)' },
  modpack: { icon: 'archive', color: 'var(--chart-4)' },
  datapack: { icon: 'file', color: 'var(--chart-1)' },
  resourcepack: { icon: 'star', color: 'var(--bad)' },
  preset: { icon: 'layers', color: 'var(--chart-2)' },
  world: { icon: 'globe', color: 'var(--chart-3)' },
};

/**
 * Route `:id` for `/market/:provider/:id`. CurseForge (`/v1/mods/{id}`), FTB and SpigotMC
 * look up projects strictly by their numeric `project_id` rather than a slug.
 */
export function itemRouteId(provider: string | undefined, project_id: string, slug?: string | null): string {
  if (provider === 'curseforge' || provider === 'ftb' || provider === 'spigot') return project_id;
  return slug || project_id;
}

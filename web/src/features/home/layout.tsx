// Home › Customize: every Home section is a block the person can reorder: drag it, or use its Move up / Move down
// buttons, and put it full width, in the main column or in the side column. The order is kept per browser under
// `h0:home-layout` (a convenience: a missing or old value falls back to the default, and new sections join it).
import { storage } from '@h0/core/storage';
import { Icon } from '@h0/ds';
import { createContext, type DragEvent, type ReactNode, useContext, useState } from 'react';

export const BLOCKS = {
  stats: 'Stat cards',
  servers: 'Your servers',
  usage: 'Players and memory',
  spotlight: 'Suggestion',
  updates: 'Updates',
  shelf: 'Marketplace',
  attention: 'Needs attention',
  uptime: 'Uptime',
  heat: 'When players are online',
  coming: 'Coming up',
  activity: 'Recent activity',
  shared: 'Shared with me',
} as const;
export type BlockId = keyof typeof BLOCKS;
export type Zone = 'wide' | 'main' | 'side';
/** `columns` marks where the two columns sit among the full-width blocks. */
export type Slot = BlockId | 'columns';
export interface HomeLayout {
  wide: Slot[];
  main: BlockId[];
  side: BlockId[];
}

const KEY = 'h0:home-layout';
export const DEFAULT_LAYOUT: HomeLayout = {
  wide: ['stats', 'columns'],
  main: ['servers', 'usage', 'spotlight', 'updates', 'shelf'],
  side: ['attention', 'uptime', 'heat', 'coming', 'activity', 'shared'],
};
const isBlock = (x: unknown): x is BlockId => typeof x === 'string' && Object.hasOwn(BLOCKS, x);

/** A stored layout made safe: unknown or repeated ids dropped, `columns` kept once, new blocks in their default zone. */
export function normalize(raw: unknown): HomeLayout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const take = (v: unknown, allowColumns: boolean): Slot[] =>
    (Array.isArray(v) ? v : []).filter((x): x is Slot => {
      if (!(isBlock(x) || (allowColumns && x === 'columns')) || seen.has(x)) return false;
      seen.add(x);
      return true;
    });
  const out: HomeLayout = {
    wide: take(r.wide, true),
    main: take(r.main, false) as BlockId[],
    side: take(r.side, false) as BlockId[],
  };
  if (!seen.size) return DEFAULT_LAYOUT;
  if (!seen.has('columns')) out.wide.push('columns');
  for (const z of ['wide', 'main', 'side'] as const)
    for (const id of DEFAULT_LAYOUT[z])
      if (id !== 'columns' && !seen.has(id)) {
        seen.add(id);
        // a new full-width block goes where the default has it: above the columns
        if (z === 'wide') out.wide.splice(out.wide.indexOf('columns'), 0, id);
        else out[z].push(id);
      }
  return out;
}

/** Puts a block at `index` of `zone`, taking it out of wherever it was. */
export function moveTo(l: HomeLayout, id: BlockId, zone: Zone, index: number): HomeLayout {
  const strip = <T extends Slot>(a: T[]) => a.filter((x) => x !== id);
  const next: HomeLayout = { wide: strip(l.wide), main: strip(l.main), side: strip(l.side) };
  const into = next[zone] as Slot[];
  into.splice(Math.max(0, Math.min(index, into.length)), 0, id);
  return next;
}

/** One place up (-1) or down (1) inside its zone. */
export function step(l: HomeLayout, id: BlockId, d: -1 | 1): HomeLayout {
  const zone = zoneOf(l, id);
  const at = (l[zone] as Slot[]).indexOf(id);
  return moveTo(l, id, zone, at + d);
}

export const zoneOf = (l: HomeLayout, id: BlockId): Zone =>
  l.main.includes(id) ? 'main' : l.side.includes(id) ? 'side' : 'wide';

interface Ctx {
  layout: HomeLayout;
  editing: boolean;
  set: (l: HomeLayout) => void;
  drag: BlockId | null;
  setDrag: (id: BlockId | null) => void;
  over: { zone: Zone; index: number } | null;
  setOver: (o: { zone: Zone; index: number } | null) => void;
}
const LayoutCtx = createContext<Ctx | null>(null);

export function useHomeLayout() {
  const [layout, setLayout] = useState<HomeLayout>(() => normalize(storage.json<unknown>(KEY, null)));
  const [editing, setEditing] = useState(false);
  const [drag, setDrag] = useState<BlockId | null>(null);
  const [over, setOver] = useState<{ zone: Zone; index: number } | null>(null);
  const set = (l: HomeLayout) => {
    setLayout(l);
    storage.setJson(KEY, l);
  };
  const reset = () => {
    setLayout(DEFAULT_LAYOUT);
    storage.remove(KEY);
  };
  const ctx: Ctx = { layout, editing, set, drag, setDrag, over, setOver };
  const isDefault = JSON.stringify(layout) === JSON.stringify(DEFAULT_LAYOUT);
  return { layout, editing, setEditing, reset, isDefault, ctx };
}

export function LayoutProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <LayoutCtx.Provider value={value}>{children}</LayoutCtx.Provider>;
}

/** A zone's container: takes drops when it is empty or the pointer is below its last block. */
export function Zone({ zone, className, children }: { zone: Zone; className?: string; children: ReactNode }) {
  const c = useContext(LayoutCtx);
  const size = c ? (c.layout[zone] as Slot[]).length : 0;
  const onDragOver = (e: DragEvent) => {
    if (!c?.drag || e.target !== e.currentTarget) return;
    e.preventDefault();
    c.setOver({ zone, index: size });
  };
  const onDrop = (e: DragEvent) => {
    if (!c?.drag) return;
    e.preventDefault();
    e.stopPropagation();
    // only a drop on the zone itself (below its last block); a gap elsewhere would use a stale target
    if (e.target !== e.currentTarget || c.over?.zone !== zone) {
      c.setDrag(null);
      c.setOver(null);
      return;
    }
    c.set(moveTo(c.layout, c.drag, c.over.zone, c.over.index));
    c.setDrag(null);
    c.setOver(null);
  };
  return (
    <div
      className={`${className ?? ''}${c?.editing ? ' hx-zone' : ''}${c?.over?.zone === zone && c.over.index >= size ? ' drop-end' : ''}`}
      data-zone={zone}
      role="group"
      aria-label={ZONE_NAME[zone]}
      onDragOver={c?.editing ? onDragOver : undefined}
      onDrop={c?.editing ? onDrop : undefined}
    >
      {children}
    </div>
  );
}

const ZONE_NAME: Record<Zone, string> = { wide: 'Full width', main: 'Main column', side: 'Side column' };
const ZONES: [Zone, string][] = [
  ['wide', 'Wide'],
  ['main', 'Main'],
  ['side', 'Side'],
];

/** One block. Outside edit mode it adds nothing to the page (display: contents). */
export function Block({ id, children }: { id: BlockId; children: ReactNode }) {
  const c = useContext(LayoutCtx);
  if (!c?.editing) return <div className="hx-blk">{children}</div>;
  const zone = zoneOf(c.layout, id);
  const list = c.layout[zone] as Slot[];
  const index = list.indexOf(id);
  const label = BLOCKS[id];
  const dropAt = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? index : index + 1;
  };
  const before = c.over?.zone === zone && c.over.index === index && c.drag !== id;
  const after =
    c.over?.zone === zone && c.over.index === index + 1 && index === list.length - 1 && c.drag !== id;
  return (
    <div
      className={`hx-blk edit${c.drag === id ? ' dragging' : ''}${before ? ' drop-before' : ''}${after ? ' drop-after' : ''}`}
      role="group"
      aria-label={label}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
        c.setDrag(id);
      }}
      onDragEnd={() => {
        c.setDrag(null);
        c.setOver(null);
      }}
      onDragOver={(e) => {
        if (!c.drag) return;
        e.preventDefault();
        e.stopPropagation();
        const at = dropAt(e);
        if (c.over?.zone !== zone || c.over.index !== at) c.setOver({ zone, index: at });
      }}
      onDrop={(e) => {
        if (!c.drag) return;
        e.preventDefault();
        e.stopPropagation();
        if (c.drag !== id)
          c.set(
            moveTo(
              c.layout,
              c.drag,
              zone,
              dropAt(e) - (zoneOf(c.layout, c.drag) === zone && list.indexOf(c.drag) < index ? 1 : 0),
            ),
          );
        c.setDrag(null);
        c.setOver(null);
      }}
    >
      <div className="hx-blk-bar">
        <span className="grip" aria-hidden="true">
          <Icon name="grip" size={14} />
        </span>
        <b title={label}>{label}</b>
        <button
          type="button"
          className="hx-btn xs icon"
          aria-label={`Move ${label} up`}
          disabled={index <= 0}
          onClick={() => c.set(step(c.layout, id, -1))}
        >
          <Icon name="up" size={14} />
        </button>
        <button
          type="button"
          className="hx-btn xs icon"
          aria-label={`Move ${label} down`}
          disabled={index >= list.length - 1}
          onClick={() => c.set(step(c.layout, id, 1))}
        >
          <Icon name="chev" size={14} />
        </button>
        <div className="hx-toggle sm" role="radiogroup" aria-label={`Where ${label} goes`}>
          {ZONES.map(([z, name]) => (
            <button
              key={z}
              type="button"
              role="radio"
              aria-checked={zone === z}
              onClick={() =>
                zone !== z &&
                c.set(
                  moveTo(
                    c.layout,
                    id,
                    z,
                    z === 'wide' ? c.layout.wide.indexOf('columns') : Number.MAX_SAFE_INTEGER,
                  ),
                )
              }
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="hx-blk-body" inert>
        {children}
      </div>
    </div>
  );
}

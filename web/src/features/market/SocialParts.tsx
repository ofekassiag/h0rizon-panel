// The Marketplace's social widgets, as tools/prototypes/market/fused.html draws them (D-046): the Minecraft-style
// pixel vote arrows (`pxArrow()`, `voteWidget()`), the Browse row star, the Watch button and the "Save to"
// popover (`savePop()`). Data and optimistic writes: social.ts. Styles: social.css (scoped under .mkf).

import type { CategoryId } from '@h0/core/marketCatalog';
import { saveCollection } from '@h0/core/marketPresets';
import {
  type AddonKey,
  addToCollection,
  type CollectionChoice,
  collectionsFor,
  removeFromCollection,
} from '@h0/core/marketSocial';
import { Icon, Popover, toast } from '@h0/ds';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useMemo, useState } from 'react';
import { collectionsKey, nextVote, useSocialOf, useVote, useWatch, type WatchMeta } from './social';
import './social.css';

const ARROW = [
  '....#....',
  '...###...',
  '..#####..',
  '.#######.',
  '#########',
  '...###...',
  '...###...',
  '...###...',
];
const ARROW_SET = new Set<string>();
ARROW.forEach((r, y) => {
  [...r].forEach((c, x) => {
    if (c === '#') ARROW_SET.add(`${x + 1},${y + 1}`);
  });
});

/** The prototype's `pxArrow()`: a pixel arrow with a black outline, lit green (up) or red (down) when chosen. */
export function PxArrow({ dir, on, size = 18 }: { dir: 'up' | 'down'; on: boolean; size?: number }) {
  const rects = useMemo(() => {
    const h = ARROW.length + 2;
    const w = (ARROW[0]?.length ?? 9) + 2;
    // the down arrow is the up one upside down
    const has = (x: number, y: number) => ARROW_SET.has(`${x},${dir === 'up' ? y : h - 1 - y}`);
    const fill = on ? (dir === 'up' ? '#55ff55' : '#ff5555') : '#8b8b8b';
    const hi = on ? (dir === 'up' ? '#b6ffb6' : '#ffb0b0') : '#c6c6c6';
    const sh = on ? (dir === 'up' ? '#2a9a2a' : '#a82a2a') : '#555555';
    const out: { x: number; y: number; f: string }[] = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (has(x, y)) out.push({ x, y, f: !has(x, y - 1) ? hi : !has(x, y + 1) ? sh : fill });
        else if (has(x + 1, y) || has(x - 1, y) || has(x, y + 1) || has(x, y - 1))
          out.push({ x, y, f: '#000' });
      }
    return { out, w, h };
  }, [dir, on]);
  return (
    <svg
      width={(size * rects.w) / rects.h}
      height={size}
      viewBox={`0 0 ${rects.w} ${rects.h}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rects.out.map((r) => (
        <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={1} height={1} fill={r.f} />
      ))}
    </svg>
  );
}

/**
 * The vote widget: up arrow, score, down arrow (a column, or a row in lists). Draws nothing until the panel has
 * answered with this add-on's votes, so a panel without the social routes shows no arrows.
 */
export function VoteWidget({
  k,
  name,
  row,
  fetch,
}: {
  k: AddonKey;
  name: string;
  row?: boolean;
  /** ask the server for this one add-on (the item page); lists use one batch instead */
  fetch?: boolean;
}) {
  const s = useSocialOf(k, fetch).data;
  const m = useVote(k);
  const [popped, setPopped] = useState<{ dir: 1 | -1; n: number } | null>(null);
  if (!s) return null;
  const v = s.my_vote;
  const press = (dir: 1 | -1) => (e: { preventDefault(): void; stopPropagation(): void }) => {
    e.preventDefault();
    e.stopPropagation();
    setPopped({ dir, n: (popped?.n ?? 0) + 1 });
    m.mutate(nextVote(v, dir));
  };
  return (
    <span className={`mf-vote${row ? ' vrow' : ''}`}>
      <button
        type="button"
        key={popped?.dir === 1 ? `u${popped.n}` : 'u'}
        className={popped?.dir === 1 ? 'vpopped' : undefined}
        aria-pressed={v === 1}
        aria-label={`Upvote ${name}`}
        onClick={press(1)}
      >
        <PxArrow dir="up" on={v === 1} />
      </button>
      <b className={v === 1 ? 'vu' : v === -1 ? 'vd' : undefined}>
        <span className="h0-sr">Score </span>
        {s.score.toLocaleString('en')}
      </b>
      <button
        type="button"
        key={popped?.dir === -1 ? `d${popped.n}` : 'd'}
        className={popped?.dir === -1 ? 'vpopped' : undefined}
        aria-pressed={v === -1}
        aria-label={`Downvote ${name}`}
        onClick={press(-1)}
      >
        <PxArrow dir="down" on={v === -1} />
      </button>
    </span>
  );
}

/** The Browse row star (`.starbtn`): watch or stop watching. Nothing until the panel answered. */
export function WatchStar({ k, meta }: { k: AddonKey; meta: WatchMeta }) {
  const s = useSocialOf(k).data;
  const m = useWatch(k, meta);
  if (!s) return null;
  return (
    <button
      type="button"
      className="mf-starbtn"
      aria-pressed={s.watching}
      aria-label={`Watch ${meta.title ?? 'this add-on'}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        m.mutate(!s.watching);
      }}
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill={s.watching ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z" />
      </svg>
    </button>
  );
}

/** The item page's Watch / Watching button (bell). Nothing until the panel answered. */
export function WatchButton({ k, meta, className }: { k: AddonKey; meta: WatchMeta; className: string }) {
  const s = useSocialOf(k).data;
  const m = useWatch(k, meta);
  if (!s) return null;
  return (
    <button
      type="button"
      className={`${className}${s.watching ? ' blue' : ''}`}
      aria-pressed={s.watching}
      onClick={() => m.mutate(!s.watching)}
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {s.watching ? 'Watching' : 'Watch'}
    </button>
  );
}

export interface SaveItem extends AddonKey {
  category: CategoryId;
  title?: string | null;
  icon_url?: string | null;
}

/**
 * "Save to" (`savePop()`): your collections, ticked when they already hold every chosen add-on; a press adds or
 * removes them; "New collection" creates one holding them.
 */
export function SavePop({
  items,
  trigger,
  align = 'end',
}: {
  items: readonly SaveItem[];
  trigger: ReactElement;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const lists = useQueries({
    queries: items.map((it) => ({
      queryKey: [...collectionsKey, 'for', it.provider, it.project_id],
      queryFn: () => collectionsFor(it.provider, it.project_id),
      enabled: open,
      staleTime: 30_000,
      retry: false,
    })),
  });
  const pending = open && lists.some((q) => q.isPending);
  const failed = lists.find((q) => q.isError)?.error as Error | undefined;
  const unavailable = lists.some((q) => q.data === null);
  const first = (lists[0]?.data ?? []) as CollectionChoice[];
  const holds = (id: string) =>
    lists.every((q) => (q.data as CollectionChoice[] | null | undefined)?.find((c) => c.id === id)?.contains);
  const what = items.length === 1 ? (items[0]?.title ?? 'this add-on') : `${items.length} add-ons`;
  const refresh = () => qc.invalidateQueries({ queryKey: collectionsKey });
  const toggle = async (c: CollectionChoice) => {
    const has = holds(c.id);
    setBusy(c.id);
    try {
      for (const [n, it] of items.entries()) {
        const inIt = (lists[n]?.data as CollectionChoice[] | null | undefined)?.find(
          (x) => x.id === c.id,
        )?.contains;
        if (has) await removeFromCollection(c.id, it.provider, it.project_id);
        else if (!inIt)
          await addToCollection(c.id, {
            provider: it.provider,
            project_id: it.project_id,
            category: it.category,
            title: it.title ?? null,
            icon_url: it.icon_url ?? null,
          });
      }
      toast({ title: has ? `Removed from ${c.name}` : `Saved to ${c.name}`, tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t change the collection', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
      await refresh();
    }
  };
  const create = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy('new');
    try {
      // title and icon are extras the extension keeps (validate.rs ItemIn), so the collection shows names at once
      const list = items.map((it) => ({
        provider: it.provider,
        project_id: it.project_id,
        category: it.category,
        title: it.title ?? null,
        icon_url: it.icon_url ?? null,
      }));
      await saveCollection(null, { name: n, description: '', public: false, items: list });
      toast({ title: `Created ${n}`, tone: 'ok' });
      setName('');
      setOpen(false);
    } catch (e) {
      toast({ title: 'Couldn’t create the collection', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
      await refresh();
    }
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={`Save ${what} to a collection`}
      className="mkf mf-savepop"
      align={align}
      trigger={trigger}
    >
      <div className="splab">Save {what} to</div>
      {pending ? <div className="mf-sp-note">Loading your collections…</div> : null}
      {failed ? <div className="mf-sp-note">{failed.message}</div> : null}
      {unavailable ? <div className="mf-sp-note">Collections aren’t available on this panel.</div> : null}
      {!pending && !failed && !unavailable && !first.length ? (
        <div className="mf-sp-note">No collections yet. Name one below.</div>
      ) : null}
      {!pending && !unavailable
        ? first.map((c) => {
            const has = holds(c.id);
            return (
              <button
                key={c.id}
                type="button"
                className="spi"
                aria-pressed={!!has}
                disabled={busy !== null}
                onClick={() => void toggle(c)}
              >
                {has ? <Icon name="check" size={14} /> : <span className="sp-gap" aria-hidden="true" />}
                <span className="sp-name">{c.name}</span>
                <small>{c.items_count}</small>
              </button>
            );
          })
        : null}
      <div className="spsep" />
      <form
        className="mf-sp-new"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input
          placeholder="New collection"
          aria-label="New collection name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="mf-btn sm" disabled={!name.trim() || busy !== null || unavailable}>
          Add
        </button>
      </form>
    </Popover>
  );
}

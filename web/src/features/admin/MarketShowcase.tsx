// Admin › Marketplace › Badges and Home layout (round 4, owner answer 4). Extension routes [Verified: extension
// src/routes/showcase.rs, src/market/showcase.rs]: GET/PUT /api/admin/h0rizon/market/badges {badges: [{slug?, name,
// color, icon, items: [{provider, project_id}]}]} (PUT replaces all, ≤30 badges and ≤500 placements; the four
// built-ins can be renamed and recoloured but not removed) and GET/PUT …/market/layout {shelves: [{kind, title?,
// hidden}], hero: {off}}.
//
// Neither is a dialog: badges are a workbench (the list on the left, the picked badge's editor and a live card
// preview on the right) and the layout is the home page itself drawn as a stack of ghost shelves you move, rename
// and switch off. Both keep a draft and show a save bar while it differs from what's saved.

import type { ProviderId } from '@h0/core/market';
import {
  BADGE_COLORS,
  BADGE_ICONS,
  type BadgeColor,
  type BadgeIcon,
  DEFAULT_LAYOUT,
  getDetail,
  type HomeLayout,
  SHELF_KINDS,
  type ShelfKind,
  shelfKey,
} from '@h0/core/marketCatalog';
import { listPresets } from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import { Button, EmptyState, Field, Icon, IconButton, Input, Select, Skeleton, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { BadgeChip } from '@/features/market/Badges';
import { h0json } from './api';
import { Shell } from './MarketCuration';

const A = '/api/admin/h0rizon/market';

interface Item {
  provider: string;
  project_id: string;
}
interface Badge {
  slug?: string;
  name: string;
  color: BadgeColor;
  icon: BadgeIcon;
  builtin?: boolean;
  items: Item[];
  /** draft-only key so new badges have a stable identity before they get a slug */
  k: string;
}

const SOURCES = [
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'hangar', label: 'Hangar' },
  { value: 'curseforge', label: 'CurseForge' },
  { value: 'preset', label: 'Server preset' },
];
const COLOR_NAME: Record<BadgeColor, string> = {
  accent: 'Blue',
  ok: 'Green',
  warn: 'Amber',
  bad: 'Red',
  teal: 'Teal',
  violet: 'Violet',
  pink: 'Pink',
  gray: 'Grey',
};
const ICON_NAME: Record<BadgeIcon, string> = {
  star: 'Star',
  check: 'Tick',
  spark: 'Spark',
  bolt: 'Bolt',
  shield: 'Shield',
  bulb: 'Bulb',
  eye: 'Eye',
  lock: 'Lock',
  plug: 'Plug',
  box: 'Box',
  layers: 'Layers',
  globe: 'Globe',
  users: 'People',
  store: 'Shop',
};

const strip = (b: Badge[]) =>
  b.map(({ slug, name, color, icon, items }) => ({ slug, name: name.trim(), color, icon, items }));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function SaveBar({
  dirty,
  busy,
  error,
  onDiscard,
  onSave,
}: {
  dirty: boolean;
  busy: boolean;
  error?: string | null;
  onDiscard: () => void;
  onSave: () => void;
}) {
  if (!dirty) return null;
  return (
    <div className="savebar" role="region" aria-label="Unsaved changes">
      <span className="grow">
        <span className="dot" />
        {error ?? 'Unsaved changes'}
      </span>
      <Button variant="ghost" onClick={onDiscard} disabled={busy}>
        Discard
      </Button>
      <Button variant="primary" busy={busy} disabled={!!error} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}

/** A project's title, read through the catalog (falls back to the id). */
function ItemName({ it }: { it: Item }) {
  const q = useQuery({
    queryKey: ['market', 'detail', it.provider, it.project_id],
    queryFn: ({ signal }) => getDetail(it.provider as ProviderId, it.project_id, signal),
    enabled: it.provider !== 'preset',
    staleTime: 30 * 60_000,
    retry: false,
  });
  const presets = usePresetOptions(it.provider === 'preset');
  const name =
    it.provider === 'preset'
      ? presets.find((p) => p.value === it.project_id)?.label
      : (q.data?.title ?? undefined);
  return (
    <span className="grow h0-bw-nm">
      <b>{name ?? it.project_id}</b>
      <small className="mute">
        {SOURCES.find((s) => s.value === it.provider)?.label ?? it.provider}
        {name ? <span className="mono"> · {it.project_id}</span> : null}
      </small>
    </span>
  );
}

function usePresetOptions(enabled: boolean) {
  const q = useQuery({
    queryKey: ['market', 'presets', 'list', ''],
    queryFn: () => listPresets({ sort: 'popular' }),
    staleTime: 5 * 60_000,
    retry: false,
    enabled,
  });
  return (q.data?.presets ?? []).map((p) => ({ value: p.id, label: p.name }));
}

function AddItem({ onAdd, taken }: { onAdd: (i: Item) => void; taken: (i: Item) => boolean }) {
  const [provider, setProvider] = useState('modrinth');
  const [id, setId] = useState('');
  const presets = usePresetOptions(provider === 'preset');
  const item = { provider, project_id: id.trim() };
  const dup = !!item.project_id && taken(item);
  const add = () => {
    if (!item.project_id || dup) return;
    onAdd(item);
    setId('');
  };
  return (
    <div className="h0-bw-add">
      <Select
        label="Source"
        value={provider}
        onChange={(v) => {
          setProvider(v);
          setId('');
        }}
        options={SOURCES}
      />
      {provider === 'preset' ? (
        <Select
          label="Preset"
          value={id}
          onChange={setId}
          placeholder={presets.length ? 'Pick a preset' : 'No presets yet'}
          options={presets}
        />
      ) : (
        <Input
          aria-label="Project id or slug"
          mono
          placeholder="Project id or slug, like essentialsx"
          value={id}
          onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
      )}
      <Button icon="plus" disabled={!item.project_id || dup} onClick={add}>
        {dup ? 'Already on it' : 'Add'}
      </Button>
    </div>
  );
}

export function MarketBadges() {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const q = useQuery({
    queryKey: ['admin', 'market', 'badges'],
    queryFn: () =>
      h0json<{ badges: Omit<Badge, 'k'>[] }>('GET', `${A}/badges`).then((d) =>
        d.badges.map((b) => ({ ...b, k: b.slug ?? b.name })),
      ),
    retry: false,
  });
  const [draft, setDraft] = useState<Badge[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data && draft === null) setDraft(q.data);
  }, [q.data, draft]);
  const list = draft ?? q.data ?? [];
  const cur = list.find((b) => b.k === pick) ?? list[0];
  const dirty = !!q.data && !!draft && !same(strip(draft), strip(q.data));
  const names = list.map((b) => b.name.trim().toLowerCase());
  const error = list.some((b) => !b.name.trim())
    ? 'Every badge needs a name.'
    : names.some((n, i) => names.indexOf(n) !== i)
      ? 'Two badges have the same name.'
      : null;
  const set = (k: string, patch: Partial<Badge>) =>
    setDraft(list.map((b) => (b.k === k ? { ...b, ...patch } : b)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...list];
    const [x] = next.splice(i, 1);
    if (x) next.splice(i + d, 0, x);
    setDraft(next);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await h0json<{ badges: Omit<Badge, 'k'>[] }>('PUT', `${A}/badges`, { badges: strip(list) });
      const fresh = r.badges.map((b) => ({ ...b, k: b.slug ?? b.name }));
      qc.setQueryData(['admin', 'market', 'badges'], fresh);
      await qc.invalidateQueries({ queryKey: ['market', 'badges'] });
      setDraft(fresh);
      setPick(fresh.find((b) => b.name === cur?.name)?.k ?? null);
      toast({ title: 'Badges saved', tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t save the badges', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const addBadge = () => {
    const k = `new-${Date.now()}`;
    setDraft([...list, { k, name: 'New badge', color: 'violet', icon: 'spark', items: [] }]);
    setPick(k);
  };
  return (
    <Shell
      crumb="Badges"
      title="Badges"
      sub="Little tags on marketplace cards that point people to the good stuff. Staff pick, Verified, New and Popular are ready to use."
      action={
        ro || !q.data ? null : (
          <Button variant="primary" icon="plus" onClick={addBadge} disabled={list.length >= 30}>
            New badge
          </Button>
        )
      }
    >
      {q.isPending ? (
        <Skeleton w="100%" h={320} />
      ) : q.isError ? (
        <div className="acard">
          <div className="erow">
            <b>Badges aren’t available</b>
            {(q.error as Error).message.includes('404')
              ? 'They come with the next H0rizon extension update.'
              : (q.error as Error).message}
          </div>
        </div>
      ) : (
        <div className="h0-bw">
          <ul className="acard h0-bw-list" aria-label="Badges">
            {list.map((b, i) => (
              <li key={b.k} className={b.k === cur?.k ? 'on' : undefined}>
                <button
                  type="button"
                  className="h0-plain h0-bw-pick"
                  aria-current={b.k === cur?.k ? 'true' : undefined}
                  onClick={() => setPick(b.k)}
                >
                  <BadgeChip b={{ ...b, name: b.name || 'Untitled' }} />
                  <small className="mute">
                    {b.items.length ? `On ${b.items.length}` : 'Not used yet'}
                    {b.builtin ? ' · built in' : ''}
                  </small>
                </button>
                {ro ? null : (
                  <span className="acts">
                    <IconButton
                      icon="up"
                      label={`Move ${b.name} up`}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    />
                    <IconButton
                      icon="chev"
                      label={`Move ${b.name} down`}
                      disabled={i === list.length - 1}
                      onClick={() => move(i, 1)}
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {cur ? (
            <section className="acard h0-bw-ed" aria-label={`Edit ${cur.name || 'badge'}`}>
              <div className="h0-bw-top">
                <div className="grow">
                  <Field label="Name" hint="One or two words read best.">
                    {({ id }) => (
                      <Input
                        id={id}
                        value={cur.name}
                        maxLength={40}
                        disabled={ro}
                        onChange={(e) => set(cur.k, { name: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                <div className="h0-bw-prev" aria-hidden="true">
                  <span className="lbl">On a card</span>
                  <div className="h0-bw-card">
                    <span className="cv">
                      <Icon name="plug" size={18} />
                    </span>
                    <b>EssentialsX</b>
                    <small className="mute">by EssentialsX Team</small>
                    <BadgeChip b={{ ...cur, name: cur.name || 'Untitled' }} small />
                  </div>
                </div>
              </div>
              <fieldset className="h0-bw-fs" disabled={ro}>
                <legend>Colour</legend>
                <div className="h0-sw" role="radiogroup" aria-label="Colour">
                  {BADGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={cur.color === c}
                      aria-label={COLOR_NAME[c]}
                      title={COLOR_NAME[c]}
                      className="h0-bdg-sw"
                      data-c={c}
                      onClick={() => set(cur.k, { color: c })}
                    >
                      {cur.color === c ? <Icon name="check" size={13} /> : null}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="h0-bw-fs" disabled={ro}>
                <legend>Icon</legend>
                <div className="h0-ig" role="radiogroup" aria-label="Icon">
                  {BADGE_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      role="radio"
                      aria-checked={cur.icon === ic}
                      aria-label={ICON_NAME[ic]}
                      title={ICON_NAME[ic]}
                      onClick={() => set(cur.k, { icon: ic })}
                    >
                      <Icon name={ic} size={16} />
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="h0-bw-fs">
                <h4 className="h0-bw-h">
                  Wears it <span className="mute">{cur.items.length}</span>
                </h4>
                {cur.items.length ? (
                  <ul className="h0-bw-items">
                    {cur.items.map((it) => (
                      <li key={`${it.provider}:${it.project_id}`}>
                        <ItemName it={it} />
                        {ro ? null : (
                          <IconButton
                            icon="x"
                            label={`Take the badge off ${it.project_id}`}
                            onClick={() =>
                              set(cur.k, {
                                items: cur.items.filter(
                                  (x) => x.provider !== it.provider || x.project_id !== it.project_id,
                                ),
                              })
                            }
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mute h0-bw-none">
                    Nothing wears this badge yet. Add a project or a preset below.
                  </p>
                )}
                {ro ? null : (
                  <AddItem
                    taken={(i) =>
                      cur.items.some((x) => x.provider === i.provider && x.project_id === i.project_id)
                    }
                    onAdd={(i) => set(cur.k, { items: [...cur.items, i] })}
                  />
                )}
              </div>
              {ro || cur.builtin ? null : (
                <div className="h0-bw-del">
                  <Button
                    variant="danger"
                    icon="trash"
                    onClick={() => {
                      setDraft(list.filter((b) => b.k !== cur.k));
                      setPick(null);
                    }}
                  >
                    Remove this badge
                  </Button>
                  <small className="mute">Nothing is lost until you save.</small>
                </div>
              )}
            </section>
          ) : (
            <EmptyState icon="star" title="No badges">
              Make one with New badge.
            </EmptyState>
          )}
        </div>
      )}
      <SaveBar
        dirty={dirty}
        busy={busy}
        error={error}
        onDiscard={() => {
          setDraft(q.data ?? null);
          setPick(null);
        }}
        onSave={() => void save()}
      />
    </Shell>
  );
}

/* ---------------- Home layout ---------------- */

const meta = (k: ShelfKind) => SHELF_KINDS.find((s) => s.kind === k);

/**
 * Fills in shelves an older saved layout doesn't name, so every shelf can be placed. Custom sections, hero slides and
 * the Trending settings (made on the Discover page, D-046 phase 2) are kept as they are, so saving here never drops them.
 */
function complete(l: HomeLayout): HomeLayout {
  const have = new Set(l.shelves.map((s) => s.kind));
  return {
    ...l,
    hero: { ...l.hero, off: !!l.hero?.off },
    shelves: [
      ...l.shelves.map((s) => ({ ...s, title: s.title ?? null, hidden: !!s.hidden })),
      ...SHELF_KINDS.filter((s) => s.kind !== 'custom' && !have.has(s.kind)).map((s) => ({
        kind: s.kind,
        title: null,
        hidden: false,
      })),
    ],
  };
}

export function MarketLayout() {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const q = useQuery({
    queryKey: ['admin', 'market', 'layout'],
    queryFn: () => h0json<{ layout: HomeLayout }>('GET', `${A}/layout`).then((d) => complete(d.layout)),
    retry: false,
  });
  const [draft, setDraft] = useState<HomeLayout | null>(null);
  const [busy, setBusy] = useState(false);
  const [moved, setMoved] = useState<string | null>(null);
  useEffect(() => {
    if (q.data && draft === null) setDraft(q.data);
  }, [q.data, draft]);
  const l = draft ?? q.data;
  const dirty = !!q.data && !!draft && !same(draft, q.data);
  const shown = l?.shelves.filter((s) => !s.hidden).length ?? 0;
  const setShelf = (key: string, patch: Partial<HomeLayout['shelves'][number]>) =>
    l && setDraft({ ...l, shelves: l.shelves.map((s) => (shelfKey(s) === key ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => {
    if (!l) return;
    const next = [...l.shelves];
    const [x] = next.splice(i, 1);
    if (!x) return;
    next.splice(i + d, 0, x);
    setMoved(shelfKey(x));
    setDraft({ ...l, shelves: next });
  };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const r = await h0json<{ layout: HomeLayout }>('PUT', `${A}/layout`, draft);
      const fresh = complete(r.layout);
      qc.setQueryData(['admin', 'market', 'layout'], fresh);
      await qc.invalidateQueries({ queryKey: ['market', 'layout'] });
      setDraft(fresh);
      toast({ title: 'Home layout saved', description: 'Everyone sees it on their next visit.', tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t save the layout', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell
      crumb="Home layout"
      title="Home layout"
      sub="Choose what the marketplace home shows, in what order and under what names."
      action={
        ro || !q.data ? null : (
          <Button variant="outline" icon="refresh" onClick={() => setDraft(complete(DEFAULT_LAYOUT))}>
            Back to the default
          </Button>
        )
      }
    >
      {q.isPending ? (
        <Skeleton w="100%" h={420} />
      ) : q.isError || !l ? (
        <div className="acard">
          <div className="erow">
            <b>The home layout isn’t available</b>
            {(q.error as Error | null)?.message.includes('404')
              ? 'It comes with the next H0rizon extension update.'
              : (q.error as Error | null)?.message}
          </div>
        </div>
      ) : (
        <div className="h0-hl">
          <ol className="h0-hl-page" aria-label="Marketplace home, top to bottom">
            <li className={`h0-hl-hero${l.hero.off ? ' off' : ''}`}>
              <div className="gh" aria-hidden="true">
                <i />
                <span>
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="h0-hl-row">
                <span className="grow">
                  <b>Featured slideshow</b>
                  <small className="mute">
                    The big banner at the top, showing the first shelf’s top four.
                  </small>
                </span>
                <Switch
                  label="Show the featured slideshow"
                  checked={!l.hero.off}
                  disabled={ro}
                  onChange={(on) => setDraft({ ...l, hero: { ...l.hero, off: !on } })}
                />
              </div>
            </li>
            {l.shelves.map((s, i) => {
              const k = shelfKey(s);
              const m =
                s.kind === 'custom'
                  ? { title: s.title ?? 'Custom section', sub: 'Custom section, edited on the Discover page' }
                  : meta(s.kind);
              return (
                <li
                  key={k}
                  className={`h0-hl-shelf${s.hidden ? ' off' : ''}${moved === k ? ' moved' : ''}`}
                  onAnimationEnd={() => setMoved(null)}
                >
                  <div className="h0-hl-row">
                    <span className="h0-hl-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="grow h0-hl-t">
                      <Input
                        aria-label={`Title for ${m?.title}`}
                        value={s.title ?? ''}
                        placeholder={m?.title}
                        maxLength={60}
                        disabled={ro}
                        onChange={(e) =>
                          setShelf(k, { title: e.target.value || (s.kind === 'custom' ? s.title : null) })
                        }
                      />
                      <small className="mute">
                        {m?.sub}
                        {s.hidden ? ' · hidden' : ''}
                      </small>
                    </span>
                    {ro ? null : (
                      <span className="acts">
                        <IconButton
                          icon="up"
                          label={`Move ${m?.title} up`}
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                        />
                        <IconButton
                          icon="chev"
                          label={`Move ${m?.title} down`}
                          disabled={i === l.shelves.length - 1}
                          onClick={() => move(i, 1)}
                        />
                      </span>
                    )}
                    <Switch
                      label={`Show ${m?.title}`}
                      checked={!s.hidden}
                      disabled={ro || (!s.hidden && shown <= 1)}
                      onChange={(on) => setShelf(k, { hidden: !on })}
                    />
                  </div>
                  <div className={`gh-row${s.kind === 'presets' ? ' ps' : ''}`} aria-hidden="true">
                    {Array.from({ length: s.kind === 'presets' ? 3 : 5 }, (_, k) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixed ghost cards
                      <i key={k} />
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          <aside className="acard h0-hl-tip">
            <Icon name="bulb" size={16} />
            <div>
              <b>How it works</b>
              <p className="mute">
                Shelves fill themselves from the catalog for each category: plugins, mods, worlds and the
                rest. Pick the projects on the Featured shelf on the{' '}
                <Link className="lnk" to="/manage/market/featured">
                  Featured
                </Link>{' '}
                page, and give projects a badge on the{' '}
                <Link className="lnk" to="/manage/market/badges">
                  Badges
                </Link>{' '}
                page. Empty shelves never show.
              </p>
            </div>
          </aside>
        </div>
      )}
      <SaveBar
        dirty={dirty}
        busy={busy}
        onDiscard={() => setDraft(q.data ?? null)}
        onSave={() => void save()}
      />
    </Shell>
  );
}

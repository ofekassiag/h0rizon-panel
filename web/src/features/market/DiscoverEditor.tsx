// The in-page Discover editor (D-046 phase 2, owner 2026-11-29: "make it possible for admin to edit the discover
// page, decide whats trending or automatic, decide what section there are, custom sections"). Admins edit a draft of
// the extension's market layout in place: move, hide, rename and delete sections, add custom sections (hand-picked
// projects with a note each, or a rule run as a catalog search), pick the hero's slides and choose how Trending is
// made. Nothing changes for players until Publish (PUT /api/admin/h0rizon/market/layout, settings.update).
import {
  type CategoryId,
  DEFAULT_TREND,
  getCatalogRegistry,
  type HeroPick,
  type HomeLayout,
  type Listing,
  type MarketPick,
  SHELF_KINDS,
  type ShelfConf,
  type ShelfDisplay,
  type ShelfRule,
  searchCatalog,
  shelfKey,
  type TrendConf,
  toPick,
} from '@h0/core/marketCatalog';
import { Button, Field, Icon, Input, RichDialog, Select, Switch, ToggleGroup } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { ItemIcon, KIND_LOOK } from './Fused';
import { TYPE } from './MarketShell';

/** Kinds a section, the trending lists and the hero can hold (presets have their own shelf). */
export const PICK_KINDS: { id: CategoryId; label: string }[] = [
  { id: 'plugin', label: 'Plugins' },
  { id: 'mod', label: 'Mods' },
  { id: 'modpack', label: 'Modpacks' },
  { id: 'datapack', label: 'Data packs' },
  { id: 'resourcepack', label: 'Resource packs' },
  { id: 'world', label: 'Worlds' },
];
const LOADERS: Record<string, string[]> = {
  plugin: ['paper', 'purpur', 'folia', 'spigot', 'velocity', 'bungeecord', 'waterfall'],
  mod: ['fabric', 'quilt', 'forge', 'neoforge'],
  modpack: ['fabric', 'quilt', 'forge', 'neoforge'],
};
const SORT_LABEL: Record<ShelfRule['sort'], string> = {
  downloads: 'Most downloaded',
  follows: 'Most followed',
  newest: 'Newest',
  updated: 'Recently updated',
};
/** Worlds come from CurseForge (the extension's one world catalog); everything else from Modrinth. */
export const providerFor = (c: CategoryId) => (c === 'world' ? 'curseforge' : 'modrinth');

/** The layout with every built-in shelf placed and the phase 2 fields filled in, so a draft can hold them all. */
export function completeLayout(l: HomeLayout | null | undefined): HomeLayout {
  const shelves = l?.shelves ?? [];
  const have = new Set(shelves.map((s) => s.kind));
  return {
    shelves: [
      ...shelves.map((s) => ({ ...s, hidden: !!s.hidden })),
      ...SHELF_KINDS.filter((k) => k.kind !== 'custom' && !have.has(k.kind)).map((k) => ({
        kind: k.kind,
        hidden: false,
      })),
    ],
    hero: { off: !!l?.hero?.off, picks: l?.hero?.picks ?? [] },
    trending: { ...DEFAULT_TREND, ...(l?.trending ?? {}) },
  };
}

/** A short random id for a new custom section. */
const newId = (title: string) =>
  `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'section'
  }-${Math.random().toString(36).slice(2, 7)}`;

/* ---------------- the bar and the frames ---------------- */

export function EditBar({
  dirty,
  busy,
  onPublish,
  onDiscard,
  onReset,
  onHero,
  onTrend,
}: {
  dirty: boolean;
  busy: boolean;
  onPublish: () => void;
  onDiscard: () => void;
  onReset: () => void;
  onHero: () => void;
  onTrend: () => void;
}) {
  return (
    <div className="mf-edbar" role="region" aria-label="Editing Discover">
      <Icon name="edit" size={16} />
      <span className="grow">
        <b>Editing Discover</b>
        <span className="mf-dim">
          {dirty ? ' · Unpublished changes. Players still see the old page.' : ' · No changes yet.'}
        </span>
      </span>
      <button type="button" className="mf-btn sm" onClick={onHero}>
        <Icon name="star" size={12} />
        Hero
      </button>
      <button type="button" className="mf-btn sm" onClick={onTrend}>
        <Icon name="up" size={12} />
        Trending
      </button>
      <button type="button" className="mf-btn sm" onClick={onReset}>
        <Icon name="refresh" size={12} />
        Reset to default
      </button>
      <button type="button" className="mf-btn sm" onClick={onDiscard}>
        {dirty ? 'Discard' : 'Done'}
      </button>
      <button type="button" className="mf-btn sm pri" disabled={!dirty || busy} onClick={onPublish}>
        {busy ? 'Publishing…' : 'Publish'}
      </button>
    </div>
  );
}

/** A section in edit mode: its name and tools above it, dimmed when hidden. */
export function EditFrame({
  conf,
  label,
  first,
  last,
  onMove,
  onHide,
  onEdit,
  onDelete,
  children,
}: {
  conf: ShelfConf;
  label: string;
  first: boolean;
  last: boolean;
  onMove: (d: -1 | 1) => void;
  onHide: () => void;
  onEdit: () => void;
  onDelete?: () => void;
  children: ReactNode;
}) {
  const kind =
    conf.kind === 'custom' ? (conf.source === 'rule' ? 'Rule section' : 'Picked section') : 'Built in';
  return (
    <div className={`mf-edsec${conf.hidden ? ' off' : ''}`} data-secid={shelfKey(conf)}>
      <div className="mf-edtools">
        <span className="mf-chip">{kind}</span>
        <b>{label}</b>
        {conf.hidden ? <span className="mf-chip wn">Hidden</span> : null}
        <span className="grow" />
        <button
          type="button"
          className="mf-btn sm mv"
          disabled={first}
          aria-label={`Move ${label} up`}
          onClick={() => onMove(-1)}
        >
          <Icon name="arrl" size={12} />
          <span className="h0-sr">Up</span>
        </button>
        <button
          type="button"
          className="mf-btn sm mv"
          disabled={last}
          aria-label={`Move ${label} down`}
          onClick={() => onMove(1)}
        >
          <Icon name="arrr" size={12} />
          <span className="h0-sr">Down</span>
        </button>
        <button type="button" className="mf-btn sm" onClick={onHide} aria-pressed={!!conf.hidden}>
          <Icon name="eye" size={12} />
          {conf.hidden ? 'Show' : 'Hide'}
        </button>
        <button type="button" className="mf-btn sm" onClick={onEdit} aria-label={`Edit ${label}`}>
          <Icon name="edit" size={12} />
          Edit
        </button>
        {onDelete ? (
          <button type="button" className="mf-btn sm" onClick={onDelete} aria-label={`Delete ${label}`}>
            <Icon name="trash" size={12} />
          </button>
        ) : null}
      </div>
      <div className="mf-edbody">{children}</div>
    </div>
  );
}

export function AddSlot({ onAdd }: { onAdd: () => void }) {
  return (
    <button type="button" className="mf-addslot" onClick={onAdd}>
      <Icon name="plus" size={14} />
      Add a section here
    </button>
  );
}

/* ---------------- the project picker ---------------- */

/** Search a kind and add projects; the picked ones in order, each with its own extra fields. */
export function ProjectPicker({
  picked,
  onChange,
  max,
  kind: startKind = 'plugin',
  extra,
  label = 'Projects',
}: {
  picked: MarketPick[];
  onChange: (next: MarketPick[]) => void;
  max: number;
  kind?: CategoryId;
  extra?: (p: MarketPick, i: number) => ReactNode;
  label?: string;
}) {
  const [kind, setKind] = useState<CategoryId>(startKind);
  const [q, setQ] = useState('');
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(h);
  }, [typed]);
  const res = useQuery({
    queryKey: ['market', 'search', 'picker', kind, q],
    queryFn: ({ signal }) =>
      searchCatalog(providerFor(kind), { category: kind, q, sort: q ? 'relevance' : 'downloads' }, signal),
    staleTime: 60_000,
    retry: false,
  });
  const hits = ((res.data?.hits ?? []) as Listing[]).slice(0, 8);
  const has = (l: Listing) => picked.some((p) => p.project_id === l.project_id);
  const move = (i: number, d: -1 | 1) => {
    const next = [...picked];
    const [x] = next.splice(i, 1);
    if (x) next.splice(i + d, 0, x);
    onChange(next);
  };
  return (
    <div className="mf-picker">
      <div className="mf-pickq">
        <Select
          label="Kind"
          width="100%"
          value={kind}
          onChange={(v) => setKind(v as CategoryId)}
          options={PICK_KINDS.map((k) => ({ value: k.id, label: k.label }))}
        />
        <Input
          lead="search"
          aria-label={`Search ${PICK_KINDS.find((k) => k.id === kind)?.label.toLowerCase()}`}
          placeholder="Search by name"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      <ul className="mf-pickres" aria-label="Search results">
        {hits.map((l) => (
          <li key={l.project_id}>
            <ItemIcon title={l.title} url={l.icon_url} icon={KIND_LOOK[kind]?.icon} size="sm" />
            <span className="t">
              <b>{l.title}</b>
              <small>by {l.author}</small>
            </span>
            <button
              type="button"
              className="mf-btn sm"
              disabled={has(l) || picked.length >= max}
              aria-label={`${has(l) ? 'Added' : 'Add'} ${l.title}`}
              onClick={() =>
                onChange([...picked, toPick({ ...l, provider: l.provider ?? providerFor(kind) }, kind)])
              }
            >
              {has(l) ? 'Added' : 'Add'}
            </button>
          </li>
        ))}
        {res.isPending ? <li className="mf-dim">Searching…</li> : null}
        {!res.isPending && !hits.length ? <li className="mf-dim">Nothing found.</li> : null}
      </ul>
      <div className="mf-grp">
        {label} · {picked.length} of {max}
      </div>
      {picked.length ? (
        <ol className="mf-picked">
          {picked.map((p, i) => (
            <li key={`${p.provider}:${p.project_id}`}>
              <div className="r">
                <ItemIcon title={p.title} url={p.icon_url} icon={KIND_LOOK[p.category]?.icon} size="sm" />
                <span className="t">
                  <b>{p.title}</b>
                  <small>{TYPE[p.category] ?? 'Project'}</small>
                </span>
                <button
                  type="button"
                  className="mf-btn sm mv"
                  disabled={i === 0}
                  aria-label={`Move ${p.title} up`}
                  onClick={() => move(i, -1)}
                >
                  <Icon name="arrl" size={12} />
                </button>
                <button
                  type="button"
                  className="mf-btn sm mv"
                  disabled={i === picked.length - 1}
                  aria-label={`Move ${p.title} down`}
                  onClick={() => move(i, 1)}
                >
                  <Icon name="arrr" size={12} />
                </button>
                <button
                  type="button"
                  className="mf-btn sm"
                  aria-label={`Remove ${p.title}`}
                  onClick={() => onChange(picked.filter((_, k) => k !== i))}
                >
                  <Icon name="x" size={12} />
                </button>
              </div>
              {extra ? extra(p, i) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mf-dim">Nothing picked yet. Search above and press Add.</p>
      )}
    </div>
  );
}

/* ---------------- the section dialog ---------------- */

const blankRule: ShelfRule = { category: 'plugin', genres: [], loaders: [], sort: 'downloads', limit: 12 };

/** New or edit: a custom section (title, line, layout, picked projects or a rule), or a built-in shelf's title. */
export function SectionDialog({
  open,
  init,
  onSave,
  onClose,
}: {
  open: boolean;
  /** null = a new custom section */
  init: ShelfConf | null;
  onSave: (s: ShelfConf) => void;
  onClose: () => void;
}) {
  const custom = !init || init.kind === 'custom';
  const [title, setTitle] = useState('');
  const [sub, setSub] = useState('');
  const [display, setDisplay] = useState<ShelfDisplay>('shelf');
  const [source, setSource] = useState<'pick' | 'rule'>('pick');
  const [items, setItems] = useState<MarketPick[]>([]);
  const [rule, setRule] = useState<ShelfRule>(blankRule);
  useEffect(() => {
    if (!open) return;
    setTitle(init?.title ?? '');
    setSub(init?.sub ?? '');
    setDisplay(init?.display ?? 'shelf');
    setSource(init?.source ?? 'pick');
    setItems(init?.items ?? []);
    setRule(init?.rule ?? blankRule);
  }, [open, init]);
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    select: (registry) => registry?.categories ?? null,
    staleTime: 600_000,
    retry: false,
    enabled: open && custom,
  });
  const genres = cats.data?.find((c) => c.id === rule.category)?.genres ?? [];
  const preview = useQuery({
    queryKey: ['market', 'search', 'rule', rule],
    queryFn: ({ signal }) =>
      searchCatalog(
        providerFor(rule.category),
        {
          category: rule.category,
          sort: rule.sort,
          genres: rule.genres.length ? rule.genres : undefined,
          loaders: rule.loaders.length ? rule.loaders : undefined,
        },
        signal,
      ),
    enabled: open && custom && source === 'rule',
    staleTime: 60_000,
    retry: false,
  });
  const sample = ((preview.data?.hits ?? []) as Listing[]).slice(0, rule.limit);
  const need =
    custom && !title.trim()
      ? 'Give the section a title.'
      : custom && source === 'pick' && !items.length
        ? 'Add at least one project.'
        : null;
  const save = () => {
    if (need) return;
    if (!custom && init) {
      onSave({ ...init, title: title.trim() || null, sub: sub.trim() || null });
      return;
    }
    onSave({
      kind: 'custom',
      id: init?.id ?? newId(title),
      title: title.trim(),
      sub: sub.trim() || null,
      hidden: !!init?.hidden,
      display,
      source,
      items: source === 'pick' ? items : [],
      rule: source === 'rule' ? rule : null,
    });
  };
  const builtinName = SHELF_KINDS.find((k) => k.kind === init?.kind)?.title;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={!init ? 'New section' : custom ? 'Edit section' : `Rename ${builtinName ?? 'shelf'}`}
      description={
        custom
          ? 'Pick the projects yourself, or set a rule and the list stays fresh on its own.'
          : 'Leave the title empty to use the built-in one.'
      }
      size={custom ? 'lg' : 'sm'}
      footerStart={need ? <span className="hint">{need}</span> : null}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!!need} onClick={save}>
            {init ? 'Save section' : 'Add section'}
          </Button>
        </>
      }
    >
      <div className="mkf mf-dlg">
        <Field label="Title" hint="{server} and {software} are filled in, e.g. “Best for {server}”.">
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={title}
              maxLength={60}
              placeholder={custom ? 'Top Plugins for Prison servers' : builtinName}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
        <Field label="Line under the title" hint="Optional.">
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={sub}
              maxLength={120}
              onChange={(e) => setSub(e.target.value)}
            />
          )}
        </Field>
        {custom ? (
          <>
            <div className="mf-dlgrow">
              <span className="lbl">Layout</span>
              <ToggleGroup
                label="Layout"
                small
                value={display}
                onChange={setDisplay}
                options={[
                  { value: 'shelf', label: 'Shelf' },
                  { value: 'grid', label: 'Grid' },
                  { value: 'list', label: 'Ranked list' },
                ]}
              />
            </div>
            <div className="mf-dlgrow">
              <span className="lbl">Projects</span>
              <ToggleGroup
                label="Where the projects come from"
                small
                value={source}
                onChange={setSource}
                options={[
                  { value: 'pick', label: 'Pick them' },
                  { value: 'rule', label: 'By a rule' },
                ]}
              />
            </div>
            {source === 'pick' ? (
              <ProjectPicker
                picked={items}
                onChange={setItems}
                max={24}
                extra={(p, i) => (
                  <Input
                    aria-label={`Note for ${p.title}`}
                    placeholder="A line about it (optional)"
                    maxLength={140}
                    value={p.note ?? ''}
                    onChange={(e) =>
                      setItems(items.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))
                    }
                  />
                )}
              />
            ) : (
              <div className="mf-rule">
                <Select
                  label="Kind"
                  value={rule.category}
                  onChange={(v) => setRule({ ...rule, category: v as CategoryId, genres: [], loaders: [] })}
                  options={PICK_KINDS.map((k) => ({ value: k.id, label: k.label }))}
                />
                <Select
                  label="Category"
                  value={rule.genres[0] ?? ''}
                  onChange={(v) => setRule({ ...rule, genres: v ? [v] : [] })}
                  options={[
                    { value: '', label: 'Any category' },
                    ...genres.map((g) => ({ value: g.id, label: g.label })),
                  ]}
                />
                {LOADERS[rule.category] ? (
                  <Select
                    label="Runs on"
                    value={rule.loaders[0] ?? ''}
                    onChange={(v) => setRule({ ...rule, loaders: v ? [v] : [] })}
                    options={[
                      { value: '', label: 'Any software' },
                      ...(LOADERS[rule.category] ?? []).map((l) => ({
                        value: l,
                        label: `${l[0]?.toUpperCase()}${l.slice(1)}`,
                      })),
                    ]}
                  />
                ) : null}
                <Select
                  label="Sort"
                  value={rule.sort}
                  onChange={(v) => setRule({ ...rule, sort: v as ShelfRule['sort'] })}
                  options={Object.entries(SORT_LABEL).map(([value, label]) => ({ value, label }))}
                />
                <Select
                  label="How many"
                  value={String(rule.limit)}
                  onChange={(v) => setRule({ ...rule, limit: Number(v) })}
                  options={[4, 6, 8, 12, 16, 24].map((n) => ({ value: String(n), label: `${n} projects` }))}
                />
                <p className="mf-prevrow" aria-live="polite">
                  <Icon name="eye" size={13} />
                  <span>
                    {preview.isPending
                      ? 'Checking the rule…'
                      : sample.length
                        ? `Shows ${sample.length} now: ${sample
                            .slice(0, 4)
                            .map((l) => l.title)
                            .join(', ')}${sample.length > 4 ? '…' : ''}`
                        : 'Nothing matches this rule right now.'}
                  </span>
                </p>
              </div>
            )}
          </>
        ) : null}
      </div>
    </RichDialog>
  );
}

/* ---------------- trending and hero ---------------- */

export function TrendDialog({
  open,
  init,
  onSave,
  onClose,
}: {
  open: boolean;
  init: TrendConf;
  onSave: (t: TrendConf) => void;
  onClose: () => void;
}) {
  const [t, setT] = useState<TrendConf>(init);
  useEffect(() => {
    if (open) setT(init);
  }, [open, init]);
  const need = t.mode === 'manual' && !t.manual.length ? 'Pick at least one project.' : null;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Trending this week"
      description="Automatic ranks by downloads gained over the window, from the panel's daily snapshots."
      size="lg"
      footerStart={need ? <span className="hint">{need}</span> : null}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!!need} onClick={() => onSave(t)}>
            Save Trending
          </Button>
        </>
      }
    >
      <div className="mkf mf-dlg">
        <div className="mf-dlgrow">
          <span className="lbl">How it’s made</span>
          <ToggleGroup
            label="How Trending is made"
            small
            value={t.mode}
            onChange={(mode) => setT({ ...t, mode })}
            options={[
              { value: 'auto', label: 'Automatic' },
              { value: 'mix', label: 'Pins + automatic' },
              { value: 'manual', label: 'Hand-picked' },
            ]}
          />
        </div>
        {t.mode !== 'manual' ? (
          <div className="mf-dlgrow">
            <span className="lbl">Window</span>
            <ToggleGroup
              label="Window"
              small
              value={t.window}
              onChange={(window) => setT({ ...t, window })}
              options={[
                { value: 'week', label: 'This week' },
                { value: 'month', label: 'This month' },
              ]}
            />
          </div>
        ) : null}
        {t.mode === 'mix' ? (
          <ProjectPicker
            label="Pinned on top"
            picked={t.pins}
            onChange={(pins) => setT({ ...t, pins })}
            max={10}
          />
        ) : null}
        {t.mode === 'manual' ? (
          <ProjectPicker
            label="Your list, in order"
            picked={t.manual}
            onChange={(manual) => setT({ ...t, manual })}
            max={24}
          />
        ) : null}
        {t.mode === 'auto' ? (
          <p className="mf-dim">
            The biggest climbers show first, with how many places each moved. A new panel shows the catalog’s
            most followed until it has a week of snapshots.
          </p>
        ) : null}
      </div>
    </RichDialog>
  );
}

export function HeroDialog({
  open,
  off,
  init,
  onSave,
  onClose,
}: {
  open: boolean;
  off: boolean;
  init: HeroPick[];
  onSave: (picks: HeroPick[], off: boolean) => void;
  onClose: () => void;
}) {
  const [picks, setPicks] = useState<HeroPick[]>(init);
  const [hide, setHide] = useState(off);
  useEffect(() => {
    if (!open) return;
    setPicks(init);
    setHide(off);
  }, [open, init, off]);
  const set = (i: number, patch: Partial<HeroPick>) =>
    setPicks(picks.map((h, k) => (k === i ? { ...h, ...patch } : h)));
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Hero slides"
      description="Pick up to 6 slides. With none picked, the hero shows the first shelf’s top projects."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(picks, hide)}>
            Save hero
          </Button>
        </>
      }
    >
      <div className="mkf mf-dlg">
        <div className="mf-swr">
          Show the hero
          <Switch label="Show the hero" checked={!hide} onChange={(v) => setHide(!v)} />
        </div>
        <ProjectPicker
          label="Slides"
          picked={picks.map((h) => h.item)}
          onChange={(items) =>
            setPicks(
              items.map(
                (item) =>
                  picks.find((h) => h.item.project_id === item.project_id) ?? {
                    item,
                    kicker: null,
                    why: null,
                  },
              ),
            )
          }
          max={6}
          extra={(p, i) => (
            <div className="mf-pair">
              <Input
                aria-label={`Kicker for ${p.title}`}
                placeholder="Kicker, e.g. Editors’ choice"
                maxLength={40}
                value={picks[i]?.kicker ?? ''}
                onChange={(e) => set(i, { kicker: e.target.value })}
              />
              <Input
                aria-label={`Why ${p.title}`}
                placeholder="Why it’s here (instead of its description)"
                maxLength={200}
                value={picks[i]?.why ?? ''}
                onChange={(e) => set(i, { why: e.target.value })}
              />
            </div>
          )}
        />
      </div>
    </RichDialog>
  );
}

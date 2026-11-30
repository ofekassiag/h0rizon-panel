// Admin › Marketplace › Badges (Marketplace-matched `.amx` workbench with a live `.dv-sc` mosaic cover card
// preview). Legacy `MarketLayout` was removed — Discover layout, hero slides, custom sections, and Trending
// modes are now edited live in place via Edit Discover on `/market`.
// Extension route [Verified: extension src/routes/showcase.rs]: GET/PUT /api/admin/h0rizon/market/badges.

import { platformLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  BADGE_COLORS,
  BADGE_ICONS,
  type BadgeColor,
  type BadgeIcon,
  getDetail,
} from '@h0/core/marketCatalog';
import { listPresets } from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import { Button, EmptyState, Field, Icon, IconButton, Input, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { BadgeChip } from '@/features/market/Badges';
import { ItemIcon, Mosaic } from '@/features/market/Fused';
import { h0json } from './api';
import { Shell } from './MarketCuration';
import '@/features/market/discover.css';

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

/** A project's title & provider logo, read through the catalog (falls back to the id). */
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
  const logo = it.provider !== 'preset' ? platformLogo(it.provider) : null;
  return (
    <span className="grow h0-bw-nm" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {it.provider !== 'preset' ? (
        <Link
          to="/market/$provider/$id"
          params={{ provider: it.provider, id: it.project_id }}
          style={{ color: 'var(--text)', textDecoration: 'none', fontWeight: 600 }}
        >
          {name ?? it.project_id}
        </Link>
      ) : (
        <b>{name ?? it.project_id}</b>
      )}
      <small className="mute" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        {logo ? <img src={logo} alt="" width={12} height={12} /> : <Icon name="layers" size={12} />}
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
    <div className="amx-badd">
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
      sub="Highlight add-ons and presets across Discover, Browse, and item pages with colour-coded tags."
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
          <EmptyState icon="star" title="Badges aren’t available">
            {(q.error as Error).message.includes('404')
              ? 'They come with the next H0rizon extension update.'
              : (q.error as Error).message}
          </EmptyState>
        </div>
      ) : (
        <div className="amx-bgrid">
          <ul className="amx-blist" aria-label="Badges">
            {list.map((b, i) => (
              <li key={b.k} className={b.k === cur?.k ? 'on' : undefined}>
                <button
                  type="button"
                  className="amx-bpick"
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
            <section className="amx-bed" aria-label={`Edit ${cur.name || 'badge'}`}>
              <div className="amx-btop">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                  <fieldset className="amx-bsec" disabled={ro}>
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
                  <fieldset className="amx-bsec" disabled={ro}>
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
                </div>

                <div className="amx-bprev mkf" aria-hidden="true">
                  <span className="lbl">Card preview</span>
                  <article className="dv-sc">
                    <div className="dv-cv mf-mosaic">
                      <Mosaic seed="EssentialsX" cols={24} rows={7} />
                      <span className="dv-ico">
                        <ItemIcon title="EssentialsX" />
                      </span>
                      <span className="dv-kt">
                        <Icon name="plug" size={12} />
                        Plugin
                      </span>
                    </div>
                    <div className="dv-bd">
                      <b>EssentialsX</b>
                      <p>Essential commands, homes, kits, and economy for survival servers.</p>
                      <span className="h0-bdgs">
                        <BadgeChip b={{ ...cur, name: cur.name || 'Untitled' }} small />
                      </span>
                    </div>
                  </article>
                </div>
              </div>

              <div className="amx-bsec">
                <h4 className="amx-bsec-h">
                  Wears it <span className="mute">({cur.items.length})</span>
                </h4>
                {cur.items.length ? (
                  <ul className="amx-bitems">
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
                  <p className="mute" style={{ margin: 0, fontSize: 13 }}>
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
                <div className="amx-bdel">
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
            <div className="acard">
              <EmptyState icon="star" title="No badges">
                Make one with New badge.
              </EmptyState>
            </div>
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

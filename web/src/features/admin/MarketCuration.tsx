// Admin › Marketplace › Featured, Flags and Sources (the AdminSidebar's Marketplace sub-pages; T1 lists + T3 rows).
// Extension routes [Verified: extension src/routes/admin.rs `market_featured`, `market_flags`, `curseforge`;
// src/market/curation.rs]: GET/PUT /api/admin/h0rizon/market/featured {items: [{section, provider, project_id,
// position, note}]} (PUT replaces the list, ≤100), GET/PUT …/flags {items: [{provider, project_id, version_id|null,
// level: malicious|vulnerable|deprecated, note}]} (≤500, a note each), GET/PUT …/curseforge {api_key|null} → {configured}
// (the key is never returned). Providers: modrinth, hangar, curseforge.
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  RichDialog,
  Select,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { h0json } from './api';

const PROVIDERS = [
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'hangar', label: 'Hangar' },
  { value: 'curseforge', label: 'CurseForge' },
];
const LEVELS = [
  { value: 'malicious', label: 'Malicious', sub: 'Install is blocked for everyone', dot: 'error' },
  { value: 'vulnerable', label: 'Vulnerable', sub: 'Install warns first', dot: 'starting' },
  { value: 'deprecated', label: 'Deprecated', sub: 'Shown with a note', dot: '' },
];
const A = '/api/admin/h0rizon/market';
const pname = (p: string) => PROVIDERS.find((x) => x.value === p)?.label ?? p;

interface Featured {
  section: string;
  provider: string;
  project_id: string;
  position: number;
  note: string | null;
}
interface Flag {
  provider: string;
  project_id: string;
  version_id: string | null;
  level: string;
  note: string;
}

export function Shell({
  crumb,
  title,
  sub,
  action,
  children,
}: {
  crumb: string;
  title: string;
  sub: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/market">
          Marketplace
        </Link>
        <Icon name="chevr" size={14} />
        <span>{crumb}</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function useList<T>(path: string) {
  return useQuery({
    queryKey: ['admin', 'market', path],
    queryFn: () => h0json<{ items: T[] }>('GET', `${A}/${path}`).then((d) => d.items),
    retry: false,
  });
}

export function MarketFeatured() {
  const qc = useQueryClient();
  const q = useList<Featured>('featured');
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: () =>
      h0json<{ categories: { id: string; label: string }[] }>(
        'GET',
        '/api/client/h0rizon/market/categories',
      ).then((d) => d.categories),
    retry: false,
  });
  const ro = !canAdmin('settings.update');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Featured>({
    section: 'featured',
    provider: 'modrinth',
    project_id: '',
    position: 0,
    note: null,
  });
  const [busy, setBusy] = useState(false);
  const sections = [
    { value: 'featured', label: 'Every home page' },
    ...(cats.data ?? []).map((c) => ({ value: c.id, label: c.label })),
  ];
  const sname = (s: string) => sections.find((x) => x.value === s)?.label ?? s;
  const put = async (items: Featured[]) => {
    setBusy(true);
    try {
      await h0json('PUT', `${A}/featured`, { items: items.map((x, i) => ({ ...x, position: i })) });
      await qc.invalidateQueries({ queryKey: ['admin', 'market', 'featured'] });
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t save the list', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const list = [...(q.data ?? [])].sort(
    (a, b) => a.section.localeCompare(b.section) || a.position - b.position,
  );
  const move = (i: number, d: -1 | 1) => {
    const a = list[i];
    const b = list[i + d];
    if (!a || !b || a.section !== b.section) return;
    const next = [...list];
    next[i] = b;
    next[i + d] = a;
    void put(next);
  };
  return (
    <Shell
      crumb="Featured"
      title="Featured"
      sub="Hand-picked projects at the top of the marketplace home and its category pages."
      action={
        ro ? null : (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Feature a project
          </Button>
        )
      }
    >
      <div
        className="acard atb"
        style={{ ['--cols' as string]: 'minmax(0,1fr) 110px minmax(0,1.2fr) minmax(0,1.4fr) 104px' }}
      >
        <div className="r h">
          <span>Shows on</span>
          <span className="x">Source</span>
          <span>Project</span>
          <span className="x">Note</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>The featured list isn’t available</b>
            {(q.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((f, i) => (
            <div className="r" key={`${f.section}:${f.provider}:${f.project_id}`}>
              <span>{sname(f.section)}</span>
              <span className="x">{pname(f.provider)}</span>
              <span className="mono" style={{ fontSize: 12.5 }}>
                {f.project_id}
              </span>
              <span className="x mute">{f.note ?? '—'}</span>
              <span className="acts">
                {ro ? null : (
                  <>
                    <IconButton
                      icon="up"
                      label={`Move ${f.project_id} up`}
                      disabled={busy || list[i - 1]?.section !== f.section}
                      onClick={() => move(i, -1)}
                    />
                    <IconButton
                      icon="chev"
                      label={`Move ${f.project_id} down`}
                      disabled={busy || list[i + 1]?.section !== f.section}
                      onClick={() => move(i, 1)}
                    />
                    <IconButton
                      icon="x"
                      label={`Remove ${f.project_id}`}
                      disabled={busy}
                      onClick={() => void put(list.filter((_, j) => j !== i))}
                    />
                  </>
                )}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="star" title="Nothing featured">
            The home page shows what’s popular until you pick something.
          </EmptyState>
        )}
      </div>
      <RichDialog
        open={adding}
        onOpenChange={setAdding}
        size="sm"
        icon="star"
        title="Feature a project"
        description="It goes last in its section; move it up after."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!draft.project_id.trim()}
              onClick={async () => {
                if (
                  await put([
                    ...list,
                    { ...draft, project_id: draft.project_id.trim(), note: draft.note?.trim() || null },
                  ])
                ) {
                  toast({ title: 'Featured', tone: 'ok' });
                  setAdding(false);
                  setDraft({ ...draft, project_id: '', note: null });
                }
              }}
            >
              Feature
            </Button>
          </>
        }
      >
        <Field label="Shows on">
          {({ id }) => (
            <Select
              id={id}
              value={draft.section}
              onChange={(section) => setDraft({ ...draft, section })}
              options={sections}
            />
          )}
        </Field>
        <Field label="Source">
          {({ id }) => (
            <Select
              id={id}
              value={draft.provider}
              onChange={(provider) => setDraft({ ...draft, provider })}
              options={PROVIDERS}
            />
          )}
        </Field>
        <Field label="Project id or slug" hint="From the project’s address, like “essentialsx”.">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={draft.project_id}
              onChange={(e) => setDraft({ ...draft, project_id: e.target.value })}
            />
          )}
        </Field>
        <Field label="Note" hint="Optional; shown on the card.">
          {({ id }) => (
            <Input
              id={id}
              value={draft.note ?? ''}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          )}
        </Field>
      </RichDialog>
    </Shell>
  );
}

export function MarketFlags() {
  const qc = useQueryClient();
  const q = useList<Flag>('flags');
  const ro = !canAdmin('settings.update');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Flag>({
    provider: 'modrinth',
    project_id: '',
    version_id: null,
    level: 'vulnerable',
    note: '',
  });
  const [busy, setBusy] = useState(false);
  const put = async (items: Flag[]) => {
    setBusy(true);
    try {
      await h0json('PUT', `${A}/flags`, { items });
      await qc.invalidateQueries({ queryKey: ['admin', 'market', 'flags'] });
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t save the flags', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const list = q.data ?? [];
  return (
    <Shell
      crumb="Flags"
      title="Flags"
      sub="Warn about, or block, projects and versions people shouldn’t install."
      action={
        ro ? null : (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Flag a project
          </Button>
        )
      }
    >
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '130px 110px minmax(0,1.2fr) minmax(0,1.6fr) 40px' }}
      >
        <div className="r h">
          <span>Level</span>
          <span className="x">Source</span>
          <span>Project</span>
          <span className="x">Note</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Flags aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((f, i) => {
            const lv = LEVELS.find((l) => l.value === f.level);
            return (
              <div className="r" key={`${f.provider}:${f.project_id}:${f.version_id}`}>
                <span className="chip">
                  <span className={`dot ${lv?.dot ?? ''}`} />
                  {lv?.label ?? f.level}
                </span>
                <span className="x">{pname(f.provider)}</span>
                <span className="nm">
                  <b className="mono" style={{ fontSize: 12.5 }}>
                    {f.project_id}
                  </b>
                  <small>{f.version_id ? `Version ${f.version_id}` : 'Every version'}</small>
                </span>
                <span className="x">{f.note}</span>
                <span className="acts">
                  {ro ? null : (
                    <IconButton
                      icon="x"
                      label={`Remove flag on ${f.project_id}`}
                      disabled={busy}
                      onClick={() => void put(list.filter((_, j) => j !== i))}
                    />
                  )}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="check" title="Nothing flagged">
            Flag a project or one version when it’s malicious, has a known hole, or is abandoned.
          </EmptyState>
        )}
      </div>
      <RichDialog
        open={adding}
        onOpenChange={setAdding}
        size="sm"
        icon="help"
        iconTone="warn"
        title="Flag a project"
        description="People see the note wherever the project shows up."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!draft.project_id.trim() || !draft.note.trim()}
              onClick={async () => {
                const item = {
                  ...draft,
                  project_id: draft.project_id.trim(),
                  version_id: draft.version_id?.trim() || null,
                  note: draft.note.trim(),
                };
                if (await put([...list, item])) {
                  toast({ title: 'Flagged', tone: 'ok' });
                  setAdding(false);
                  setDraft({ ...draft, project_id: '', version_id: null, note: '' });
                }
              }}
            >
              Flag
            </Button>
          </>
        }
      >
        <Field label="Level">
          {({ id }) => (
            <Select
              id={id}
              value={draft.level}
              onChange={(level) => setDraft({ ...draft, level })}
              options={LEVELS.map((l) => ({ value: l.value, label: l.label, aside: l.sub }))}
            />
          )}
        </Field>
        <Field label="Source">
          {({ id }) => (
            <Select
              id={id}
              value={draft.provider}
              onChange={(provider) => setDraft({ ...draft, provider })}
              options={PROVIDERS}
            />
          )}
        </Field>
        <Field label="Project id or slug">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={draft.project_id}
              onChange={(e) => setDraft({ ...draft, project_id: e.target.value })}
            />
          )}
        </Field>
        <Field label="Version id" hint="Optional: empty flags every version.">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={draft.version_id ?? ''}
              onChange={(e) => setDraft({ ...draft, version_id: e.target.value })}
            />
          )}
        </Field>
        <Field label="Note" hint="Why, in a sentence people will understand.">
          {({ id }) => (
            <Input
              id={id}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          )}
        </Field>
      </RichDialog>
    </Shell>
  );
}

export function MarketSources() {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const q = useQuery({
    queryKey: ['admin', 'market', 'curseforge'],
    // accepted: whether CurseForge takes the stored key (false = refused, null = unknown)
    queryFn: () => h0json<{ configured: boolean; accepted?: boolean | null }>('GET', `${A}/curseforge`),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const put = async (api_key: string | null) => {
    setBusy(true);
    try {
      const r = await h0json<{ configured: boolean; accepted?: boolean | null }>('PUT', `${A}/curseforge`, {
        api_key,
      });
      if (api_key && r?.accepted === false)
        toast({
          title: 'CurseForge refused this key',
          description:
            'It is saved, but CurseForge answers 403 to it. Check or make a new key at console.curseforge.com.',
          tone: 'error',
        });
      else toast({ title: api_key ? 'CurseForge key saved' : 'CurseForge key removed', tone: 'ok' });
      setOpen(false);
      setKey('');
      await qc.invalidateQueries({ queryKey: ['admin', 'market', 'curseforge'] });
      await qc.invalidateQueries({ queryKey: ['market', 'categories'] });
    } catch (e) {
      toast({ title: 'Couldn’t save the key', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const on = !!q.data?.configured;
  const refused = on && q.data?.accepted === false;
  return (
    <Shell
      crumb="Sources"
      title="Sources"
      sub="Where the marketplace finds plugins, mods, modpacks and worlds."
    >
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="frow">
              <div className="fl2">
                <b>Modrinth</b>
                <small>Plugins, mods, modpacks, datapacks and shaders. Always on; no key needed.</small>
              </div>
              <div className="ctl">
                <span className="chip">
                  <span className="dot running" />
                  On
                </span>
              </div>
            </div>
            <div className="frow">
              <div className="fl2">
                <b>Hangar</b>
                <small>Paper plugins. Always on; no key needed.</small>
              </div>
              <div className="ctl">
                <span className="chip">
                  <span className="dot running" />
                  On
                </span>
              </div>
            </div>
            <div className="frow">
              <div className="fl2">
                <b>CurseForge</b>
                <small>
                  Needs an API key from console.curseforge.com. Stored encrypted, never shown again.
                </small>
              </div>
              <div className="ctl">
                {q.isError ? (
                  <span className="mute">Needs the H0rizon extension</span>
                ) : (
                  <div className="secret">
                    {refused ? (
                      <span className="st" style={{ color: 'var(--bad)' }}>
                        Refused by CurseForge
                      </span>
                    ) : (
                      <span className="st">
                        {on ? <Icon name="check" size={13} /> : null}
                        {on ? 'Set' : 'Not set'}
                      </span>
                    )}
                    {ro ? null : (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
                          {on ? 'Replace' : 'Set'}
                        </Button>
                        {on ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            busy={busy}
                            onClick={() => void put(null)}
                            style={{ color: 'var(--bad)' }}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <RichDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) setKey('');
          setOpen(o);
        }}
        size="sm"
        icon="key"
        title={on ? 'Replace CurseForge key' : 'Set CurseForge key'}
        description="Stored encrypted and never shown again."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!key.trim()}
              onClick={() => void put(key.trim())}
            >
              Save key
            </Button>
          </>
        }
      >
        <Field label="API key">
          {({ id }) => (
            <Input
              id={id}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          )}
        </Field>
      </RichDialog>
    </Shell>
  );
}

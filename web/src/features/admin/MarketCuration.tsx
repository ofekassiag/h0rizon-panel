// Admin › Marketplace › Flags and Sources (Marketplace-matched `.amx` design; shared `Shell` also used by
// Badges and Official presets). Legacy `MarketFeatured` was removed — Discover curation lives directly in the
// in-page Edit Discover editor on `/market`.
// Extension routes [Verified: extension src/routes/admin.rs `market_flags`, `curseforge`]:
// GET/PUT /api/admin/h0rizon/market/flags, GET/PUT …/curseforge {api_key|null} → {configured, accepted?}.

import { platformLogo } from '@h0/core/logos';
import { canAdmin } from '@h0/core/permissions';
import { Button, EmptyState, Field, Icon, Input, RichDialog, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useMemo, useState } from 'react';
import { h0json } from './api';
import './adminMarket.css';

const PROVIDERS = [
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'hangar', label: 'Hangar' },
  { value: 'curseforge', label: 'CurseForge' },
];

const LEVELS = [
  { value: 'malicious', label: 'Malicious', sub: 'Install is blocked for everyone', tone: 'bad' as const },
  { value: 'vulnerable', label: 'Vulnerable', sub: 'Install warns first', tone: 'warn' as const },
  { value: 'deprecated', label: 'Deprecated', sub: 'Shown with a note', tone: '' as const },
];

const A = '/api/admin/h0rizon/market';
const pname = (p: string) => PROVIDERS.find((x) => x.value === p)?.label ?? p;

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
      <div className="amx">
        <div className="amx-head">
          <div>
            <h2>{title}</h2>
            <p className="amx-sub">{sub}</p>
          </div>
          <div className="acts">
            <Link className="btn out" to="/market">
              <Icon name="out" size={14} />
              Open Marketplace
            </Link>
            {action}
          </div>
        </div>
        {children}
      </div>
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

export function MarketFlags() {
  const qc = useQueryClient();
  const q = useList<Flag>('flags');
  const ro = !canAdmin('settings.update');
  const [adding, setAdding] = useState(false);
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [find, setFind] = useState('');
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
  const malicious = list.filter((f) => f.level === 'malicious').length;
  const vulnerable = list.filter((f) => f.level === 'vulnerable').length;
  const deprecated = list.filter((f) => f.level === 'deprecated').length;

  const shown = useMemo(() => {
    const needle = find.trim().toLowerCase();
    return list
      .map((f, idx) => ({ f, idx }))
      .filter(({ f }) => {
        if (levelFilter !== 'all' && f.level !== levelFilter) return false;
        if (
          needle &&
          !`${f.project_id} ${f.provider} ${f.version_id ?? ''} ${f.note}`.toLowerCase().includes(needle)
        )
          return false;
        return true;
      });
  }, [list, levelFilter, find]);

  return (
    <Shell
      crumb="Flags"
      title="Security flags"
      sub="Warn server owners about, or block, projects and versions that shouldn’t be installed."
      action={
        ro ? null : (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Flag a project
          </Button>
        )
      }
    >
      <div className="amx-kpis" role="group" aria-label="Flag counts">
        <button
          type="button"
          className="amx-kpi"
          aria-pressed={levelFilter === 'all'}
          onClick={() => setLevelFilter('all')}
        >
          <div className="amx-kpi-top">
            <span className="amx-kpi-lbl">All flags</span>
            <span className="amx-kpi-ico">
              <Icon name="shield" size={14} />
            </span>
          </div>
          <b className="amx-kpi-val">{list.length}</b>
          <span className="amx-kpi-sub">Active rules</span>
        </button>

        <button
          type="button"
          className={`amx-kpi tone-bad${malicious ? ' has-items' : ''}`}
          aria-pressed={levelFilter === 'malicious'}
          onClick={() => setLevelFilter((cur) => (cur === 'malicious' ? 'all' : 'malicious'))}
        >
          <div className="amx-kpi-top">
            <span className="amx-kpi-lbl">Malicious</span>
            <span className="amx-kpi-ico">
              <Icon name="lock" size={14} />
            </span>
          </div>
          <b className="amx-kpi-val">{malicious}</b>
          <span className="amx-kpi-sub">Blocked from installs</span>
        </button>

        <button
          type="button"
          className={`amx-kpi tone-warn${vulnerable ? ' has-items' : ''}`}
          aria-pressed={levelFilter === 'vulnerable'}
          onClick={() => setLevelFilter((cur) => (cur === 'vulnerable' ? 'all' : 'vulnerable'))}
        >
          <div className="amx-kpi-top">
            <span className="amx-kpi-lbl">Vulnerable</span>
            <span className="amx-kpi-ico">
              <Icon name="help" size={14} />
            </span>
          </div>
          <b className="amx-kpi-val">{vulnerable}</b>
          <span className="amx-kpi-sub">Warns before install</span>
        </button>

        <button
          type="button"
          className="amx-kpi"
          aria-pressed={levelFilter === 'deprecated'}
          onClick={() => setLevelFilter((cur) => (cur === 'deprecated' ? 'all' : 'deprecated'))}
        >
          <div className="amx-kpi-top">
            <span className="amx-kpi-lbl">Deprecated</span>
            <span className="amx-kpi-ico">
              <Icon name="clock" size={14} />
            </span>
          </div>
          <b className="amx-kpi-val">{deprecated}</b>
          <span className="amx-kpi-sub">Shown with notice</span>
        </button>
      </div>

      {list.length > 0 ? (
        <div className="amx-bar">
          <div className="amx-tabs" role="group" aria-label="Filter by severity">
            {(
              [
                ['all', 'All', list.length],
                ['malicious', 'Malicious', malicious],
                ['vulnerable', 'Vulnerable', vulnerable],
                ['deprecated', 'Deprecated', deprecated],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                className="amx-tab"
                aria-pressed={levelFilter === id}
                onClick={() => setLevelFilter(id)}
              >
                {label}
                <span
                  className={`amx-tab-cnt${id === 'malicious' && count ? ' hot' : id === 'vulnerable' && count ? ' warm' : ''}`}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>
          <div className="amx-search">
            <Icon name="search" size={14} />
            <input
              placeholder="Filter flagged projects…"
              aria-label="Filter flags"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      {q.isPending ? (
        <Skeleton w="100%" h={140} />
      ) : q.isError ? (
        <div className="acard">
          <EmptyState icon="x" title="Flags aren’t available">
            {(q.error as Error).message}
          </EmptyState>
        </div>
      ) : shown.length ? (
        <div className="amx-list">
          {shown.map(({ f, idx }) => {
            const lv = LEVELS.find((l) => l.value === f.level);
            const logo = platformLogo(f.provider);
            return (
              <article
                key={`${f.provider}:${f.project_id}:${f.version_id ?? ''}`}
                className={`amx-card${f.level === 'malicious' ? ' flagged' : ''}`}
              >
                <div className="amx-card-top">
                  <div className="amx-card-id">
                    <span className={`amx-tile ${f.level === 'malicious' ? 'tone-bad' : 'tone-warn'}`}>
                      <Icon name={f.level === 'malicious' ? 'lock' : 'shield'} size={18} />
                    </span>
                    <div className="amx-card-title">
                      <div className="amx-card-h">
                        <Link
                          to="/market/$provider/$id"
                          params={{ provider: f.provider, id: f.project_id }}
                          className="mono"
                        >
                          {f.project_id}
                        </Link>
                        <span className={`amx-pill ${lv?.tone ?? ''}`}>{lv?.label ?? f.level}</span>
                        <span className="amx-pill">
                          {logo ? <img src={logo} alt="" width={12} height={12} /> : null}
                          {pname(f.provider)}
                        </span>
                        <span className="amx-pill">
                          {f.version_id ? `Version ${f.version_id}` : 'Every version'}
                        </span>
                      </div>
                      <p className="amx-body">{f.note}</p>
                    </div>
                  </div>
                  {ro ? null : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={`Remove flag on ${f.project_id}`}
                      onClick={() => void put(list.filter((_, j) => j !== idx))}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="acard">
          <EmptyState icon="check" title={list.length ? 'No flags match this filter' : 'Nothing flagged'}>
            {list.length
              ? 'Try clearing the search or picking All flags.'
              : 'Flag a project or version when it’s malicious, has a known vulnerability, or is abandoned.'}
          </EmptyState>
        </div>
      )}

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

const BUILTIN_SOURCES = [
  {
    id: 'modrinth',
    name: 'Modrinth',
    kind: 'Plugins, mods, modpacks, datapacks, resource packs',
    desc: 'Primary open catalog for modern Minecraft add-ons. Always on; no API key required.',
  },
  {
    id: 'hangar',
    name: 'Hangar',
    kind: 'Paper & Velocity plugins',
    desc: 'PaperMC’s official plugin repository, fused seamlessly with Modrinth rows. Always on.',
  },
  {
    id: 'spigot',
    name: 'SpigotMC',
    kind: 'Spigot & Paper plugins',
    desc: 'Classic Bukkit/Spigot plugin catalog fetched via Spiget. Direct jar downloads into plugins/.',
  },
  {
    id: 'ftb',
    name: 'FTB',
    kind: 'Modpacks',
    desc: 'Feed The Beast official modpacks available in Browse and Create server. Always on.',
  },
  {
    id: 'atlauncher',
    name: 'ATLauncher',
    kind: 'Modpacks',
    desc: 'Community modpacks available for one-click server instances. Always on.',
  },
] as const;

export function MarketSources() {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const q = useQuery({
    queryKey: ['admin', 'market', 'curseforge'],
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
  const cfLogo = platformLogo('curseforge');

  return (
    <Shell
      crumb="Sources"
      title="Catalog sources"
      sub="Where the marketplace discovers plugins, mods, modpacks, resource packs, and worlds."
    >
      <div className="amx-sgrid">
        <article className={`amx-scard${refused ? ' is-err' : ''}`}>
          <div className="amx-scard-top">
            <span className="amx-slogo">
              {cfLogo ? <img src={cfLogo} alt="" width={24} height={24} /> : <Icon name="store" size={18} />}
            </span>
            <div className="amx-scard-h">
              <b>CurseForge</b>
              <small>Mods, modpacks, and Marketplace Worlds</small>
            </div>
            {q.isError ? (
              <span className="amx-pill">Unavailable</span>
            ) : refused ? (
              <span className="amx-pill bad">Refused by CurseForge</span>
            ) : on ? (
              <span className="amx-pill ok">
                <Icon name="check" size={12} />
                Set
              </span>
            ) : (
              <span className="amx-pill warn">Not set</span>
            )}
          </div>
          <p className="amx-scard-desc">
            Requires an API key from console.curseforge.com. Stored encrypted and never shown again; enables
            CurseForge search and the Worlds category.
          </p>
          <div className="amx-scard-ft">
            <span className="hint">
              {q.isError ? 'Needs the H0rizon extension' : on ? 'API key configured' : 'Optional catalog'}
            </span>
            {ro || q.isError ? null : (
              <div className="amx-acts">
                <Button variant={on ? 'outline' : 'primary'} size="sm" onClick={() => setOpen(true)}>
                  {on ? 'Replace' : 'Set'}
                </Button>
                {on ? (
                  <Button variant="danger" size="sm" busy={busy} onClick={() => void put(null)}>
                    Remove
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </article>

        {BUILTIN_SOURCES.map((src) => {
          const logo = platformLogo(src.id);
          return (
            <article key={src.id} className="amx-scard">
              <div className="amx-scard-top">
                <span className="amx-slogo">
                  {logo ? <img src={logo} alt="" width={24} height={24} /> : <Icon name="store" size={18} />}
                </span>
                <div className="amx-scard-h">
                  <b>{src.name}</b>
                  <small>{src.kind}</small>
                </div>
                <span className="amx-pill ok">
                  <Icon name="check" size={12} />
                  On
                </span>
              </div>
              <p className="amx-scard-desc">{src.desc}</p>
              <div className="amx-scard-ft">
                <span className="hint">Built-in · no API key needed</span>
              </div>
            </article>
          );
        })}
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

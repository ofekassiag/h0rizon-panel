// Admin › Marketplace › Official presets (round 4, owner answer 3): presets the panel's admins stand behind. Two ways to
// make one, picked from two big cards at the top: **Start from scratch** opens a builder on the page itself (software,
// version, projects found in the catalog, a few game settings, with the card it will become beside it), and **Copy a
// server** picks a server or instance and opens the same Publish wizard players use. Either way the new preset is
// approved and marked Official straight away. Below, every public preset with an Official switch.
// Extension [Verified: src/routes/presets.rs `admin::moderate`]: POST /api/admin/h0rizon/market/presets/{id}/{action}
// {reason?} with approve, official, unofficial (official needs the round 4 extension install). Presets: core
// marketCatalog `publishPreset` (POST …/presets + submit), manifest from `@h0/core/presetMaker`.

import type { ProviderId } from '@h0/core/market';
import {
  compactNumber,
  getVersions,
  httpsOnly,
  type Listing,
  publishPreset,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import { getTargets } from '@h0/core/marketEngine';
import { listPresets } from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import {
  addableKinds,
  loadersFor,
  pickVersion,
  SCRATCH_PROPERTIES,
  SCRATCH_SOFTWARE,
  type ScratchPick,
  type ScratchSoftware,
  scratchManifest,
} from '@h0/core/presetMaker';
import {
  Button,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Segmented,
  Select,
  Skeleton,
  Spinner,
  Switch,
  toast,
} from '@h0/ds';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { BadgeChip } from '@/features/market/Badges';
import { type PublishSource, PublishWizard } from '@/features/market/PublishWizard';
import { h0json, useAdminServers } from './api';
import { Shell } from './MarketCuration';

const A = '/api/admin/h0rizon/market/presets';
const KIND_LABEL: Record<string, string> = { plugin: 'Plugins', mod: 'Mods', datapack: 'Data packs' };

/** Approve a just-submitted preset and mark it Official. Returns the status it ends in. */
async function makeOfficial(id: string): Promise<string> {
  const e = encodeURIComponent(id);
  await h0json('POST', `${A}/${e}/approve`, {}).catch((err: Error) => {
    // already public (approved earlier) is fine
    if (!/pending|status|conflict/i.test(err.message)) throw err;
  });
  await h0json('POST', `${A}/${e}/official`, {});
  return 'published';
}

function Scratch({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [sw, setSw] = useState<ScratchSoftware>('paper');
  const [mc, setMc] = useState('');
  const [kind, setKind] = useState(addableKinds('paper')[0] ?? 'plugin');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [picks, setPicks] = useState<ScratchPick[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [props, setProps] = useState<Record<string, string>>(() =>
    Object.fromEntries(SCRATCH_PROPERTIES.map((p) => [p.key, p.def])),
  );
  const [busy, setBusy] = useState(false);
  const versions = useMcVersions(sw.toUpperCase());
  const mcList = (versions.data ?? []).filter((v) => !v.snapshot).slice(0, 40);
  const mcInfo = mcList.find((v) => v.id === mc);
  useEffect(() => {
    if (mcList.length && !mcList.some((v) => v.id === mc)) setMc(mcList[0]?.id ?? '');
  }, [mcList, mc]);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const results = useQuery({
    queryKey: ['admin', 'scratch', 'search', kind, sw, mc, dq],
    queryFn: ({ signal }) =>
      searchCatalog(
        'modrinth',
        {
          category: kind,
          q: dq || undefined,
          loaders: loadersFor(sw, kind),
          gameVersion: mc,
          sort: 'downloads',
        },
        signal,
      ),
    enabled: !!mc,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
  });
  const chooseSw = (s: ScratchSoftware) => {
    setSw(s);
    setKind(addableKinds(s)[0] ?? 'datapack');
    // picks for another loader wouldn't install; keep data packs, they run anywhere
    setPicks((p) => p.filter((x) => x.kind === 'datapack'));
  };
  const add = async (l: Listing) => {
    setAdding(l.project_id);
    try {
      const provider = (l.provider ?? 'modrinth') as ProviderId;
      const vs = await getVersions(provider, l.project_id, {
        category: kind,
        loaders: loadersFor(sw, kind),
        gameVersion: mc,
      });
      const v = vs && pickVersion(vs, mc, loadersFor(sw, kind));
      if (!v) {
        toast({ title: `${l.title} has no version for ${mc}`, tone: 'error' });
        return;
      }
      setPicks((p) => [
        ...p,
        {
          kind,
          provider,
          project: l.project_id,
          version: v.id,
          title: l.title,
          icon_url: l.icon_url ?? null,
        },
      ]);
    } catch (e) {
      toast({ title: `Couldn’t add ${l.title}`, description: (e as Error).message, tone: 'error' });
    } finally {
      setAdding(null);
    }
  };
  const nameOk = name.trim().length >= 3 && name.trim().length <= 48;
  const verOk = /^\d+\.\d+\.\d+$/.test(version.trim());
  const ready =
    nameOk && verOk && !!mc && summary.trim().length <= 120 && (picks.length > 0 || sw !== 'vanilla');
  const publish = async () => {
    setBusy(true);
    try {
      const manifest = scratchManifest({
        name,
        version,
        software: sw,
        mc,
        java: mcInfo?.java ?? null,
        picks,
        properties: props,
      });
      const p = await publishPreset({
        name: name.trim(),
        summary: summary.trim(),
        body: '',
        tags: [],
        kind: 'preset',
        visibility: 'public',
        version: version.trim(),
        changelog: 'First version',
        manifest,
      });
      await makeOfficial(p.id);
      await qc.invalidateQueries({ queryKey: ['market', 'presets'] });
      toast({ title: `${name.trim()} is live`, description: 'Marked Official.', tone: 'ok' });
      onDone();
    } catch (e) {
      toast({ title: 'Couldn’t publish the preset', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const has = (l: Listing) => picks.some((p) => p.project === l.project_id);
  const swLabel = SCRATCH_SOFTWARE.find((s) => s.id === sw)?.label ?? sw;
  return (
    <section className="h0-pm" aria-label="New preset from scratch">
      <div className="h0-pm-form">
        <div className="acard h0-pm-sec">
          <h3>
            <span className="n">1</span>About it
          </h3>
          <div className="h0-row2">
            <Field label="Name" error={name && !nameOk ? '3 to 48 characters.' : undefined}>
              {({ id }) => (
                <Input
                  id={id}
                  value={name}
                  maxLength={48}
                  placeholder="Cozy Survival"
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Field label="Version" error={verOk ? undefined : 'Like 1.0.0.'}>
              {({ id }) => (
                <Input id={id} mono value={version} onChange={(e) => setVersion(e.target.value)} />
              )}
            </Field>
          </div>
          <Field label="One line about it" hint="Shown on the card. Up to 120 characters.">
            {({ id }) => (
              <Input
                id={id}
                value={summary}
                maxLength={120}
                placeholder="Land claims, an economy and a friendly spawn"
                onChange={(e) => setSummary(e.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="acard h0-pm-sec">
          <h3>
            <span className="n">2</span>Runs on
          </h3>
          <div className="h0-pm-sw" role="radiogroup" aria-label="Software">
            {SCRATCH_SOFTWARE.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={sw === s.id}
                onClick={() => chooseSw(s.id)}
              >
                <b>{s.label}</b>
                <small>{s.sub}</small>
              </button>
            ))}
          </div>
          <Field label="Minecraft version">
            {({ id }) => (
              <Select
                id={id}
                value={mc}
                onChange={setMc}
                placeholder={versions.isPending ? 'Loading versions…' : 'Pick a version'}
                options={mcList.map((v) => ({ value: v.id, label: v.id }))}
              />
            )}
          </Field>
        </div>
        <div className="acard h0-pm-sec">
          <h3>
            <span className="n">3</span>What it comes with
          </h3>
          <div className="h0-pm-find">
            {addableKinds(sw).length > 1 ? (
              <Segmented
                label="Kind"
                value={kind}
                onChange={setKind}
                options={addableKinds(sw).map((k) => ({ value: k, label: KIND_LABEL[k] ?? k }))}
              />
            ) : null}
            <Input
              aria-label={`Search ${KIND_LABEL[kind]?.toLowerCase()}`}
              placeholder={`Search ${KIND_LABEL[kind]?.toLowerCase()} for ${swLabel} ${mc}`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <ul className="h0-pm-res" aria-label="Search results" aria-busy={results.isFetching}>
            {results.isPending && mc ? (
              <li>
                <Skeleton w="100%" h={120} />
              </li>
            ) : (
              (results.data?.hits ?? []).slice(0, 8).map((l) => (
                <li key={l.project_id}>
                  <span className="tile" style={{ ['--h' as string]: hueOf(l.title) }}>
                    {httpsOnly(l.icon_url) ? (
                      <img src={httpsOnly(l.icon_url) ?? ''} alt="" width={28} height={28} loading="lazy" />
                    ) : (
                      <Icon name="plug" size={16} />
                    )}
                  </span>
                  <span className="grow h0-bw-nm">
                    <b>{l.title}</b>
                    <small className="mute">
                      by {l.author} · {compactNumber(l.downloads)} downloads
                    </small>
                  </span>
                  {has(l) ? (
                    <span className="h0-pm-in">
                      <Icon name="check" size={13} />
                      Added
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      icon="plus"
                      busy={adding === l.project_id}
                      disabled={!!adding}
                      onClick={() => void add(l)}
                      aria-label={`Add ${l.title}`}
                    >
                      Add
                    </Button>
                  )}
                </li>
              ))
            )}
            {results.data && !results.data.hits.length ? (
              <li className="mute">Nothing found for {mc}.</li>
            ) : null}
          </ul>
        </div>
        <div className="acard h0-pm-sec">
          <h3>
            <span className="n">4</span>Game settings
          </h3>
          <div className="h0-pm-props">
            {SCRATCH_PROPERTIES.map((p) => (
              <Field key={p.key} label={p.label}>
                {({ id }) =>
                  p.options ? (
                    <Select
                      id={id}
                      value={props[p.key] ?? p.def}
                      onChange={(v) => setProps({ ...props, [p.key]: v })}
                      options={p.options}
                    />
                  ) : (
                    <Input
                      id={id}
                      value={props[p.key] ?? ''}
                      inputMode={p.key === 'max-players' ? 'numeric' : undefined}
                      maxLength={p.key === 'motd' ? 59 : 4}
                      onChange={(e) =>
                        setProps({
                          ...props,
                          [p.key]:
                            p.key === 'max-players' ? e.target.value.replace(/\D/g, '') : e.target.value,
                        })
                      }
                    />
                  )
                }
              </Field>
            ))}
          </div>
        </div>
      </div>
      <aside className="h0-pm-side" aria-label="Preview">
        <article className="pc h0-pm-card">
          <span className="cov" style={{ ['--h' as string]: hueOf(name || 'preset') }}>
            {['layers', 'store', 'star', 'plug'].map((m) => (
              <span className="mini" key={m}>
                <Icon name={m as 'plug'} size={16} />
              </span>
            ))}
          </span>
          <div className="pc-b">
            <b>{name.trim() || 'Your preset'}</b>
            <small>by your panel</small>
            <span className="h0-bdgs">
              <BadgeChip small b={{ name: 'Official', color: 'accent', icon: 'shield' }} />
            </span>
            <small>{summary.trim() || `${picks.length} things on ${swLabel} ${mc}`}</small>
          </div>
        </article>
        <div className="acard h0-pm-list">
          <div className="h0-pm-lh">
            <b>In this preset</b>
            <span className="mute">{picks.length}</span>
          </div>
          {picks.length ? (
            <ul>
              {picks.map((p) => (
                <li key={`${p.provider}:${p.project}`}>
                  <span className="grow h0-bw-nm">
                    <b>{p.title}</b>
                    <small className="mute">{KIND_LABEL[p.kind]?.replace(/s$/, '')}</small>
                  </span>
                  <IconButton
                    icon="x"
                    label={`Remove ${p.title}`}
                    onClick={() => setPicks(picks.filter((x) => x !== p))}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mute">
              {sw === 'vanilla'
                ? 'Add at least one data pack.'
                : 'Just the server so far. Add plugins from the search.'}
            </p>
          )}
          <Button variant="primary" size="lg" busy={busy} disabled={!ready} onClick={() => void publish()}>
            Publish as Official
          </Button>
          <small className="mute">Goes live straight away. You can turn Official off below.</small>
        </div>
      </aside>
    </section>
  );
}

function CopyServer({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const servers = useAdminServers();
  const [server, setServer] = useState('');
  const [target, setTarget] = useState('__server');
  const [open, setOpen] = useState(false);
  const s = servers.data?.find((x) => x.uuid === server);
  const short = s?.uuid_short ? String(s.uuid_short) : s?.uuid.slice(0, 8);
  const targets = useQuery({
    queryKey: ['admin', 'preset-targets', short],
    queryFn: () => getTargets(short ?? ''),
    enabled: !!short,
    retry: false,
  });
  const t = targets.data?.find((x) => (x.instance ?? '__server') === target);
  const source: PublishSource | null =
    s && short
      ? {
          server: short,
          serverName: s.name,
          instance: target === '__server' ? null : target,
          software: t?.software ?? null,
          version: t?.version ?? null,
        }
      : null;
  return (
    <section className="acard h0-pm-copy" aria-label="New preset from a server">
      <p className="mute">
        Its plugins, mods and settings are copied (never passwords or player data). Pick a server, then which
        part of it.
      </p>
      <div className="h0-row2">
        <Select
          label="Server"
          value={server}
          onChange={(v) => {
            setServer(v);
            setTarget('__server');
          }}
          placeholder={servers.isPending ? 'Loading servers…' : 'Pick a server'}
          options={(servers.data ?? []).map((x) => ({ value: x.uuid, label: x.name }))}
        />
        <Select
          label="Copy"
          value={target}
          onChange={setTarget}
          placeholder={targets.isFetching ? 'Looking…' : 'The whole server'}
          options={
            targets.data?.length
              ? targets.data.map((x) => ({
                  value: x.instance ?? '__server',
                  label: x.instance
                    ? `Instance ${x.name}${x.active ? ' (running)' : ''}`
                    : 'The whole server',
                }))
              : [{ value: '__server', label: 'The whole server' }]
          }
        />
      </div>
      <div className="h0-pm-go">
        {targets.isFetching ? <Spinner size={16} /> : null}
        <Button variant="primary" icon="arrr" disabled={!source} onClick={() => setOpen(true)}>
          Continue
        </Button>
      </div>
      <PublishWizard
        open={open}
        source={source}
        onClose={() => {
          setOpen(false);
          void qc.invalidateQueries({ queryKey: ['market', 'presets'] });
        }}
        onPublished={async (p) => {
          await makeOfficial(p.id);
          onDone();
          return 'published';
        }}
      />
    </section>
  );
}

export function OfficialPresets() {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const [mode, setMode] = useState<'scratch' | 'copy' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['market', 'presets', 'list', 'admin-official'],
    queryFn: () => listPresets({ sort: 'popular' }),
    retry: false,
  });
  const presets = list.data?.presets ?? [];
  const official = presets.filter((p) => p.official).length;
  const toggle = async (id: string, name: string, on: boolean) => {
    setBusy(id);
    try {
      await h0json('POST', `${A}/${encodeURIComponent(id)}/${on ? 'official' : 'unofficial'}`, {});
      await qc.invalidateQueries({ queryKey: ['market', 'presets'] });
      toast({ title: on ? `${name} is Official` : `${name} is no longer Official`, tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t change it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Shell
      crumb="Official presets"
      title="Official presets"
      sub="Whole servers your panel stands behind. They wear an Official tag in the marketplace."
    >
      {ro ? null : (
        <div className="h0-pm-pick" role="radiogroup" aria-label="Make a preset">
          {(
            [
              ['scratch', 'spark', 'Start from scratch', 'Pick the software, plugins and settings here'],
              ['copy', 'copy', 'Copy a server', 'Turn a server or instance you already run into a preset'],
            ] as const
          ).map(([m, icon, title, sub]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(mode === m ? null : m)}
            >
              <span className="ic">
                <Icon name={icon} size={20} />
              </span>
              <span>
                <b>{title}</b>
                <small>{sub}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {mode === 'scratch' ? <Scratch onDone={() => setMode(null)} /> : null}
      {mode === 'copy' ? <CopyServer onDone={() => setMode(null)} /> : null}
      <div className="h0-pm-h">
        <h3>In the marketplace</h3>
        <span className="mute">{presets.length ? `${official} of ${presets.length} official` : null}</span>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: 'minmax(0,1.6fr) minmax(0,1fr) 120px 90px 110px' }}
      >
        <div className="r h">
          <span>Preset</span>
          <span className="x">By</span>
          <span className="x">Runs on</span>
          <span className="x">Installs</span>
          <span>Official</span>
        </div>
        {list.isPending ? (
          <Skeleton w="100%" h={120} />
        ) : list.isError ? (
          <div className="erow">
            <b>Presets aren’t available</b>
            {(list.error as Error).message}
          </div>
        ) : presets.length ? (
          presets.map((p) => (
            <div className="r" key={p.id}>
              <span className="h0-bw-nm">
                <b>{p.name}</b>
                <small className="mute">{p.summary || p.slug}</small>
              </span>
              <span className="x">{p.publisher.name}</span>
              <span className="x">
                {p.software[0]?.toUpperCase()}
                {p.software.slice(1)} {p.version}
              </span>
              <span className="x">{compactNumber(p.downloads)}</span>
              <span>
                <Switch
                  label={`${p.name} is Official`}
                  checked={!!p.official}
                  disabled={ro || busy === p.id}
                  onChange={(on) => void toggle(p.id, p.name, on)}
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="layers" title="No presets yet">
            Make the first one above.
          </EmptyState>
        )}
      </div>
    </Shell>
  );
}

// Admin › Marketplace › Official presets (Marketplace-matched `.amx` design with live `.dv-sc` mosaic cover
// card preview, software logos, and elevated preset list). Lets admins build an Official preset from scratch,
// copy an existing server/instance, or toggle Official status on public presets.
// Extension [Verified: src/routes/presets.rs `admin::moderate`]: POST /api/admin/h0rizon/market/presets/{id}/{action}.

import { softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  compactNumber,
  getVersions,
  httpsOnly,
  type Listing,
  publishPreset,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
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
import { ItemIcon, Mosaic } from '@/features/market/Fused';
import { type PublishSource, PublishWizard } from '@/features/market/PublishWizard';
import { h0json, useAdminServers } from './api';
import { Shell } from './MarketCuration';
import '@/features/market/discover.css';

const A = '/api/admin/h0rizon/market/presets';
const KIND_LABEL: Record<string, string> = { plugin: 'Plugins', mod: 'Mods', datapack: 'Data packs' };

/** Approve a just-submitted preset and mark it Official. Returns the status it ends in. */
async function makeOfficial(id: string): Promise<string> {
  const e = encodeURIComponent(id);
  await h0json('POST', `${A}/${e}/approve`, {}).catch((err: Error) => {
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
    <section className="amx-pmgrid" aria-label="New preset from scratch">
      <div className="amx-pmform">
        <div className="amx-pmsec">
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

        <div className="amx-pmsec">
          <h3>
            <span className="n">2</span>Runs on
          </h3>
          <div className="amx-pmsw" role="radiogroup" aria-label="Software">
            {SCRATCH_SOFTWARE.map((s) => {
              const sLogo = softwareLogo(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={sw === s.id}
                  onClick={() => chooseSw(s.id)}
                >
                  {sLogo ? <img src={sLogo} alt="" width={24} height={24} /> : <Icon name="box" size={18} />}
                  <span>
                    <b>{s.label}</b>
                    <small>{s.sub}</small>
                  </span>
                </button>
              );
            })}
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

        <div className="amx-pmsec">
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
                  <ItemIcon title={l.title} url={httpsOnly(l.icon_url)} size="sm" />
                  <span className="grow h0-bw-nm">
                    <b>{l.title}</b>
                    <small className="mute">
                      by {l.author} · {compactNumber(l.downloads)} downloads
                    </small>
                  </span>
                  {has(l) ? (
                    <span className="amx-pill ok">
                      <Icon name="check" size={12} />
                      Added
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      icon="plus"
                      size="sm"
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

        <div className="amx-pmsec">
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

      <aside className="amx-pmside" aria-label="Preview">
        <div className="mkf">
          <article className="dv-sc">
            <div className="dv-cv mf-mosaic">
              <Mosaic seed={name.trim() || 'Official preset'} cols={26} rows={8} />
              <span className="dv-ico">
                <ItemIcon title={name.trim() || 'Preset'} />
              </span>
              <span className="dv-kt">
                <Icon name="layers" size={12} />
                Preset
              </span>
            </div>
            <div className="dv-bd">
              <b>{name.trim() || 'Your preset'}</b>
              <p>{summary.trim() || `${picks.length} add-ons on ${swLabel} ${mc}`}</p>
              <span className="h0-bdgs">
                <BadgeChip small b={{ name: 'Official', color: 'accent', icon: 'shield' }} />
              </span>
              <div className="dv-ft">
                <span className="amx-pill">
                  {softwareLogo(sw) ? (
                    <img src={softwareLogo(sw) ?? ''} alt="" width={12} height={12} />
                  ) : null}
                  {swLabel} {mc}
                </span>
              </div>
            </div>
          </article>
        </div>

        <div className="amx-pmsec">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <b>In this preset</b>
            <span className="amx-pill">{picks.length}</span>
          </div>
          {picks.length ? (
            <ul className="amx-bitems">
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
            <p className="mute" style={{ margin: 0, fontSize: 13 }}>
              {sw === 'vanilla'
                ? 'Add at least one data pack.'
                : 'Just the server so far. Add plugins or mods from the search.'}
            </p>
          )}
          <Button variant="primary" size="lg" busy={busy} disabled={!ready} onClick={() => void publish()}>
            Publish as Official
          </Button>
          <small className="mute">Goes live straight away. You can toggle Official off below anytime.</small>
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
    <section className="amx-pmsec" aria-label="New preset from a server">
      <p className="mute" style={{ margin: 0, fontSize: 13 }}>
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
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
      sub="Curated server setups your panel stands behind. They wear an Official badge across the marketplace."
    >
      {ro ? null : (
        <div className="amx-pmpick" role="radiogroup" aria-label="Make a preset">
          {(
            [
              [
                'scratch',
                'spark',
                'Start from scratch',
                'Pick the software, add-ons, and game settings here',
              ],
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

      <div className="amx-bar">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>In the marketplace</h3>
          {presets.length ? (
            <span className="mute" style={{ fontSize: 12.5 }}>
              {official} of {presets.length} official
            </span>
          ) : null}
        </div>
      </div>

      {list.isPending ? (
        <Skeleton w="100%" h={140} />
      ) : list.isError ? (
        <div className="acard">
          <EmptyState icon="layers" title="Presets aren’t available">
            {(list.error as Error).message}
          </EmptyState>
        </div>
      ) : presets.length ? (
        <div className="amx-list">
          {presets.map((p) => {
            const sLogo = softwareLogo(p.software);
            return (
              <div key={p.id} className="amx-prow">
                <ItemIcon title={p.name} url={httpsOnly(p.cover_url)} />
                <div className="amx-prow-info">
                  <div className="amx-prow-top">
                    <b>{p.name}</b>
                    {p.official ? (
                      <BadgeChip small b={{ name: 'Official', color: 'accent', icon: 'shield' }} />
                    ) : null}
                    <span className="amx-pill">
                      {sLogo ? <img src={sLogo} alt="" width={13} height={13} /> : null}
                      {softwareName(p.software)} {p.version}
                    </span>
                  </div>
                  <div className="amx-prow-meta">
                    <span>{p.summary || p.slug}</span>
                    <span>·</span>
                    <span>by {p.publisher.name}</span>
                    <span>·</span>
                    <span>{compactNumber(p.downloads)} installs</span>
                  </div>
                </div>
                <Switch
                  label={`${p.name} is Official`}
                  checked={!!p.official}
                  disabled={ro || busy === p.id}
                  onChange={(on) => void toggle(p.id, p.name, on)}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="acard">
          <EmptyState icon="layers" title="No presets yet">
            Make the first official preset using the cards above.
          </EmptyState>
        </div>
      )}
    </Shell>
  );
}

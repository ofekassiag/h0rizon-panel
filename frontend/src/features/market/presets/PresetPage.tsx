import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { freeSlug, SLUG_RE } from '@/features/instances/model';
import { useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { compactNumber } from '@/lib/marketCatalog';
import { getTargets } from '@/lib/marketEngine';
import { getPreset, type PresetDetail, planPreset, remixPreset } from '@/lib/marketPresets';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { ReportButton, Reviews } from '../community/Reviews';
import { softwareName } from '../compat';
import { itemPath, ListingIcon, PROVIDER_NAME } from '../components';
import { reviewPlan } from '../engineUi';
import { Gallery } from '../Gallery';
import { SafeMarkdown } from '../SafeMarkdown';
import { useTargets } from '../targets';
import { HealthBadge, presetPath, Stars } from './PresetCards';
import { PresetDiffView } from './PresetDiffView';

type Tab = 'overview' | 'contents' | 'versions' | 'reviews';

/**
 * Preset page (`/market/presets/:slug`, MARKETPLACE_PLAN.md §8): what the preset sets up, requirements, versions,
 * reviews, health and estimate, and **Install**, which asks "Replace current instance" or "Create new instance"
 * (§8.2) and shows the diff before the usual plan review and typed confirmation.
 */
export function PresetPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['market', 'preset', slug], queryFn: () => getPreset(slug), retry: false });
  const [tab, setTab] = useState<Tab>('overview');
  const [mode, setMode] = useState<null | 'create' | 'replace'>(
    params.get('mode') === 'create' ? 'create' : null,
  );
  const remix = useMutation({
    mutationFn: () => remixPreset(slug),
    onSuccess: (p) => {
      toast('A private copy is in your presets. Change it and publish it as your own.');
      nav(`/market/publish?edit=${encodeURIComponent(p.id)}`);
    },
    onError: (e) => toastError((e as Error).message),
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={360} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return (
      <EmptyState>
        This preset doesn't exist, or presets need the marketplace update (extension v0.8).
      </EmptyState>
    );
  const p = q.data;
  const m = p.manifest;
  const required = m.components.filter((c) => c.required);
  const optional = m.components.filter((c) => !c.required);
  return (
    <div className="mk mk-item">
      <div className="mk-head">
        <ListingIcon url={p.cover_url} size={72} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h2>{p.name}</h2>
          <p className="mute">{p.summary}</p>
          <div className="mk-meta">
            <Link to={`/market/publishers/${encodeURIComponent(p.publisher.uuid)}`}>
              {p.publisher.name}
              {p.publisher.verified ? ' ✓' : ''}
            </Link>
            <span>
              {softwareName(m.software.id)} {m.software.version}
            </span>
            <span>
              <Icon name="download" size={14} /> {compactNumber(p.downloads)} installs
            </span>
            <Stars avg={p.rating.avg} count={p.rating.count} />
            <HealthBadge health={p.health} />
            {p.verified_build ? <span className="mk-compat compatible">Verified on H0rizon</span> : null}
            {p.kind === 'bundle' ? <span className="mk-src">Starter bundle</span> : null}
            {p.based_on ? (
              <span>
                Based on <Link to={presetPath(p.based_on.slug)}>{p.based_on.name}</Link>
              </span>
            ) : null}
          </div>
        </div>
      </div>
      {p.mine && p.status !== 'published' ? (
        <div className="card" role="status">
          {p.status === 'pending'
            ? 'Waiting for a moderator. Only you can see it until it is approved.'
            : p.status === 'rejected'
              ? `Rejected: ${p.reject_reason ?? 'no reason given'}. Change it and submit again.`
              : `This preset is ${p.status} and ${p.visibility}.`}{' '}
          <Link to={`/market/publish?edit=${encodeURIComponent(p.id)}`}>Edit</Link>
        </div>
      ) : null}
      <div className="mk-body">
        <div className="mk-main">
          <div className="seg" role="tablist" aria-label="Sections">
            {(
              [
                ['overview', 'Overview'],
                ['contents', `Contents (${m.components.length})`],
                ['versions', 'Versions'],
                ['reviews', 'Reviews'],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'on' : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={tab}>
            {tab === 'overview' ? (
              <>
                {p.body ? (
                  <div className="card">
                    <SafeMarkdown text={p.body} />
                  </div>
                ) : null}
                {p.gallery.length ? <Gallery images={p.gallery} /> : null}
              </>
            ) : tab === 'contents' ? (
              <PresetContents p={p} required={required} optional={optional} />
            ) : tab === 'versions' ? (
              <div className="lst">
                {p.versions.map((v) => (
                  <div key={v.id} className="lr" style={{ flexWrap: 'wrap' }}>
                    <div className="grow">
                      <b>
                        {v.version}{' '}
                        {v.version === p.current_version ? <span className="chip">current</span> : null}
                      </b>
                      <small>{ago(v.created_at)}</small>
                    </div>
                    {v.changelog ? (
                      <div style={{ flexBasis: '100%' }}>
                        <SafeMarkdown text={v.changelog} />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <Reviews provider="local" id={p.slug} />
            )}
          </div>
        </div>
        <aside className="mk-side">
          <section className="card mk-install" aria-label="Install">
            <h3>Install</h3>
            <p className="cap">
              A preset sets up a whole server: software, plugins, settings{m.world ? ' and a world' : ''}.
            </p>
            <button type="button" className="pbtn wh mk-install-btn" onClick={() => setMode('create')}>
              Create a new instance
            </button>
            <button type="button" className="pbtn ol mk-install-btn" onClick={() => setMode('replace')}>
              Replace an existing instance
            </button>
            <button
              type="button"
              className="pbtn ol"
              disabled={remix.isPending}
              onClick={() => remix.mutate()}
            >
              Remix
            </button>
            <ReportButton kind="preset" target={p.slug} />
          </section>
          <Requirements p={p} />
        </aside>
      </div>
      {mode ? <PresetInstall preset={p} mode={mode} onMode={setMode} prefer={params.get('server')} /> : null}
    </div>
  );
}

function PresetContents({
  p,
  required,
  optional,
}: {
  p: PresetDetail;
  required: PresetDetail['manifest']['components'];
  optional: PresetDetail['manifest']['components'];
}) {
  const m = p.manifest;
  const row = (c: PresetDetail['manifest']['components'][number]) => (
    <div key={c.id} className="lr">
      <ListingIcon url={c.icon_url} size={28} />
      <span className="grow">
        <Link to={itemPath(c.provider as never, c.project, c.category)}>{c.title || c.project}</Link>{' '}
        <small className="mute">
          {c.category} · {PROVIDER_NAME[c.provider as keyof typeof PROVIDER_NAME] ?? c.provider}
        </small>
      </span>
    </div>
  );
  return (
    <div className="mk">
      <section className="lst" aria-label="Required">
        <div className="lr">
          <b>Required ({required.length})</b>
        </div>
        {required.map(row)}
      </section>
      {optional.length ? (
        <section className="lst" aria-label="Optional">
          <div className="lr">
            <b>Optional ({optional.length})</b>
            <small className="mute">You choose these when installing.</small>
          </div>
          {optional.map(row)}
        </section>
      ) : null}
      {Object.keys(m.properties ?? {}).length ? (
        <section className="card" aria-label="Settings">
          <h3>server.properties</h3>
          <dl className="mk-facts-dl">
            {Object.entries(m.properties ?? {}).map(([k, v]) => (
              <div key={k}>
                <dt className="mono">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {m.files?.length ? (
        <section className="card" aria-label="Config files">
          <h3>Config files</h3>
          <ul className="mk-plan-list">
            {m.files.map((f) => (
              <li key={f.path}>
                <span className="mono">{f.path}</span>{' '}
                <small className="mute">{f.mode === 'replace' ? 'replaced' : 'merged'}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Requirements({ p }: { p: PresetDetail }) {
  const m = p.manifest;
  const mem = m.resources?.memory_mb;
  return (
    <section className="card mk-facts" aria-label="Requirements">
      <h3>Requirements</h3>
      <dl>
        <dt>Software</dt>
        <dd>
          {softwareName(m.software.id)} {m.software.version}
        </dd>
        {m.java?.min ? (
          <>
            <dt>Java</dt>
            <dd>{m.java.min}+</dd>
          </>
        ) : null}
        {mem?.min || mem?.recommended ? (
          <>
            <dt>Memory</dt>
            <dd>
              {mem.min ? `${(mem.min / 1024).toFixed(1)} GB min` : ''}
              {mem.min && mem.recommended ? ', ' : ''}
              {mem.recommended ? `${(mem.recommended / 1024).toFixed(1)} GB recommended` : ''}
            </dd>
          </>
        ) : null}
        {m.resources?.disk_mb?.min ? (
          <>
            <dt>Disk</dt>
            <dd>{(m.resources.disk_mb.min / 1024).toFixed(1)} GB</dd>
          </>
        ) : null}
        {p.estimate ? (
          <>
            <dt>Typical use</dt>
            <dd>
              about {(p.estimate.memory_mb_p50 / 1024).toFixed(1)} GB with up to {p.estimate.players_peak_p90}{' '}
              players
              <small className="mute"> ({p.estimate.samples} servers on this panel)</small>
            </dd>
          </>
        ) : null}
        <dt>Updated</dt>
        <dd>{ago(p.updated_at)}</dd>
      </dl>
    </section>
  );
}

/** Install flow: Create new instance (§8.3) or Replace an existing one (§8.4). */
function PresetInstall({
  preset,
  mode,
  onMode,
  prefer,
}: {
  preset: PresetDetail;
  mode: 'create' | 'replace';
  onMode: (m: null | 'create' | 'replace') => void;
  prefer: string | null;
}) {
  const m = preset.manifest;
  const { targets } = useTargets();
  const servers = useServers();
  const all = (servers.data?.data ?? []) as ApiServer[];
  // create: servers that run instances and allow installing; replace: any installed instance
  const createServers = all.filter(
    (s) =>
      s.startup && /\.h0\/boot\.sh/.test(s.startup) && can(s, 'files.create') && can(s, 'settings.install'),
  );
  const preferServer = prefer?.split('|')[0] ?? null;
  // derived defaults: the lists load after the first render, so a picked value overrides a computed one
  const [serverPick, setServer] = useState<string | null>(null);
  const server =
    serverPick ?? createServers.find((s) => s.uuid === preferServer)?.uuid ?? createServers[0]?.uuid ?? '';
  const replaceTargets = targets;
  const [targetPick, setTargetKey] = useState<string | null>(null);
  const defaultTarget =
    replaceTargets.find((x) => `${x.serverId}|${x.instance ?? ''}` === prefer) ??
    replaceTargets.find((x) => x.active) ??
    replaceTargets[0];
  const targetKey =
    targetPick ?? (defaultTarget ? `${defaultTarget.serverId}|${defaultTarget.instance ?? ''}` : '');
  const target = replaceTargets.find((t) => `${t.serverId}|${t.instance ?? ''}` === targetKey) ?? null;
  const takenSlugs = targets.filter((t) => t.serverId === server).map((t) => t.instance ?? '');
  const [name, setName] = useState(preset.name);
  const slug = useMemo(() => freeSlug(name, takenSlugs), [name, takenSlugs]);
  const versions = m.software.versions?.length ? m.software.versions : [m.software.version];
  const [version, setVersion] = useState(m.software.version);
  const optional = m.components.filter((c) => !c.required);
  const [picked, setPicked] = useState<string[]>([]);
  const [replaceWorld, setReplaceWorld] = useState(false);
  const [testBoot, setTestBoot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [diff, setDiff] = useState<Awaited<ReturnType<typeof planPreset>> | null>(null);
  /** any change invalidates the diff shown */
  const reset = (fn: () => void) => {
    setDiff(null);
    fn();
  };
  const serverId = mode === 'create' ? server : (target?.serverId ?? '');
  const engine = useQuery({
    queryKey: ['server', serverId, 'market', 'targets'],
    queryFn: () => getTargets(serverId).catch(() => null),
    enabled: !!serverId,
    retry: false,
  });
  const incompatibleSoftware = mode === 'replace' && target?.software && target.software !== m.software.id;

  const preview = async () => {
    setBusy(true);
    try {
      const r = await planPreset(serverId, {
        preset: preset.slug,
        mode,
        target: mode === 'replace' ? (target?.instance ?? null) : undefined,
        new_instance: mode === 'create' ? { name: name.trim(), slug, version } : undefined,
        optional: picked,
        replace_world: mode === 'replace' ? replaceWorld : undefined,
        test_boot: testBoot,
      });
      setDiff(r);
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    if (!diff) return;
    const where = mode === 'create' ? name.trim() : (target?.instanceName ?? target?.serverName ?? '');
    const job = await reviewPlan({
      server: serverId,
      plan: diff.plan,
      title:
        mode === 'create' ? `Create ${name.trim()} from ${preset.name}` : `Apply ${preset.name} to ${where}`,
      confirmName: where,
      allowOnRestart: mode === 'replace',
    });
    if (job) {
      toast(
        mode === 'create'
          ? 'Creating the instance. It shows under Instances when it is ready.'
          : 'Applying the preset. Progress shows in the corner.',
      );
      onMode(null);
    }
  };

  const canPreview =
    !!serverId &&
    engine.data !== null &&
    !busy &&
    (mode === 'create' ? !!name.trim() && SLUG_RE.test(slug) : !!target && !incompatibleSoftware);
  return (
    <section className="card mk-preset-install" aria-label="Install the preset">
      <div className="hdr">
        <div>
          <h3>Install {preset.name}</h3>
        </div>
        <div className="seg" role="radiogroup" aria-label="How to install">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'create'}
            className={mode === 'create' ? 'on' : undefined}
            onClick={() => reset(() => onMode('create'))}
          >
            Create new instance
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'replace'}
            className={mode === 'replace' ? 'on' : undefined}
            onClick={() => reset(() => onMode('replace'))}
          >
            Replace current instance
          </button>
        </div>
      </div>
      {mode === 'create' ? (
        createServers.length ? (
          <div className="lst">
            <div className="lr">
              <div className="grow">
                <b>Server</b>
                <small>
                  The new instance shares this server's memory, disk and port. Your other instances are not
                  touched.
                </small>
              </div>
              <Select
                aria-label="Server"
                value={server}
                onChange={(v) => reset(() => setServer(v))}
                options={createServers.map((s) => ({ value: s.uuid, label: s.name }))}
              />
            </div>
            <div className="lr">
              <div className="grow">
                <b>Name</b>
                <small>
                  Folder <span className="mono">instances/{slug || '…'}</span>
                </small>
              </div>
              <input
                className="inp prin"
                aria-label="Instance name"
                value={name}
                maxLength={64}
                onChange={(e) => reset(() => setName(e.target.value))}
              />
            </div>
            <div className="lr">
              <div className="grow">
                <b>Minecraft version</b>
                <small>{softwareName(m.software.id)}; only the versions this preset supports.</small>
              </div>
              <Select
                aria-label="Minecraft version"
                value={version}
                onChange={(v) => reset(() => setVersion(v))}
                options={versions.map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>
        ) : (
          <p className="cap">
            None of your servers runs instances yet, so there is nowhere to create one. Ask an admin to switch
            a server to the H0rizon egg or <Link to="/">create a new server</Link> if self-serve is on.
          </p>
        )
      ) : (
        <div className="lst">
          <div className="lr">
            <div className="grow">
              <b>Instance to replace</b>
              <small>
                Only what the preset contains is changed; everything else is kept. A restore point is made
                first.
              </small>
            </div>
            <Select
              aria-label="Instance to replace"
              value={targetKey}
              onChange={(v) => reset(() => setTargetKey(v))}
              options={replaceTargets.map((t) => ({
                value: `${t.serverId}|${t.instance ?? ''}`,
                label: `${t.serverName}${t.instance ? ` › ${t.instanceName ?? t.instance}` : ''} (${t.software ?? '?'} ${t.version ?? ''})`,
              }))}
            />
          </div>
          {incompatibleSoftware ? (
            <div className="lr">
              <p className="bad">
                This preset needs {softwareName(m.software.id)}, and{' '}
                {target?.instanceName ?? target?.serverName} runs {softwareName(target?.software)}.{' '}
                <button type="button" className="mk-link" onClick={() => onMode('create')}>
                  Create a new instance instead
                </button>
              </p>
            </div>
          ) : null}
          {m.world ? (
            <div className="lr">
              <label className="mk-check grow">
                <input
                  type="checkbox"
                  checked={replaceWorld}
                  onChange={(e) => reset(() => setReplaceWorld(e.target.checked))}
                />
                <span>Also replace the world with the preset's world (off: your world stays)</span>
              </label>
            </div>
          ) : null}
        </div>
      )}
      {optional.length ? (
        <fieldset className="mk-radio">
          <legend className="cap">Optional components</legend>
          {optional.map((c) => (
            <label key={c.id} className="mk-check">
              <input
                type="checkbox"
                checked={picked.includes(c.id)}
                onChange={(e) =>
                  reset(() =>
                    setPicked((x) => (e.target.checked ? [...x, c.id] : x.filter((y) => y !== c.id))),
                  )
                }
              />
              <span>
                {c.title || c.project} <small className="mute">{c.category}</small>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <label className="mk-check">
        <input
          type="checkbox"
          checked={testBoot}
          onChange={(e) => reset(() => setTestBoot(e.target.checked))}
        />
        <span>Test-boot first: try it on a temporary copy and only apply it if the server starts</span>
      </label>
      {engine.data === null ? (
        <p className="cap">Presets need the marketplace update (extension v0.8) on this server.</p>
      ) : null}
      {diff ? <PresetDiffView diff={diff.diff} /> : null}
      <div className="hdr" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="pbtn ol" onClick={() => onMode(null)}>
          Cancel
        </button>
        {diff ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={!!diff.plan.blocked}
            onClick={() => void apply()}
          >
            Continue
          </button>
        ) : (
          <button type="button" className="pbtn wh" disabled={!canPreview} onClick={() => void preview()}>
            {busy ? 'Checking…' : 'Show what changes'}
          </button>
        )}
      </div>
    </section>
  );
}

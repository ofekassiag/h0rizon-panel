import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import type { ProviderId } from '@/lib/market';
import {
  type CategoryId,
  checkFlags,
  compactNumber,
  getDetail,
  getVersions,
  httpsOnly,
  isCategory,
  isProvider,
  type ListingDetail,
  type ListingVersion,
  searchCatalog,
} from '@/lib/marketCatalog';
import { getTargets, planInstall } from '@/lib/marketEngine';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { AddToCollection } from './community/AddToCollection';
import { ReportButton, Reviews } from './community/Reviews';
import { checkCompat, type Fix, softwareName, type TargetProfile } from './compat';
import { CardGrid, CompatBadge, ListingCard, ListingIcon, PROVIDER_NAME } from './components';
import { reviewPlan } from './engineUi';
import { Gallery } from './Gallery';
import { destination, installVersion, STRATEGY } from './installItem';
import { SafeMarkdown } from './SafeMarkdown';
import { TargetPicker, targetKey, useSelectedTarget, useTargets } from './targets';

type Tab = 'overview' | 'gallery' | 'versions' | 'dependencies' | 'alternatives' | 'reviews';

const guessCategory = (d: ListingDetail | null | undefined, hint: string | null): CategoryId => {
  if (isCategory(hint ?? undefined)) return hint as CategoryId;
  if (d?.category && isCategory(d.category)) return d.category;
  const l = d?.loaders ?? [];
  return l.some((x) => ['fabric', 'forge', 'neoforge', 'quilt'].includes(x)) &&
    !l.some((x) => ['paper', 'spigot', 'bukkit'].includes(x))
    ? 'mod'
    : 'plugin';
};

/**
 * Item page (`/market/p/:provider/:id`, MARKETPLACE_PLAN.md §3 "Marketplace item page"): overview, gallery,
 * versions with changelogs, dependencies and alternatives (§13 #6), plus an install card that checks the chosen
 * target, explains incompatibilities with fixes (§13 #5) and shows security flags (§13 #17).
 */
export function ItemPage() {
  // not `:id`: the shell treats an `id` param as a server id
  const { provider: rawP, project: id = '' } = useParams();
  const [params] = useSearchParams();
  const provider: ProviderId | null = isProvider(rawP) ? rawP : null;
  const detail = useQuery({
    queryKey: ['market', 'detail', provider, id],
    queryFn: ({ signal }) => getDetail(provider as ProviderId, id, signal),
    enabled: !!provider,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const category = guessCategory(detail.data, params.get('category'));
  const versions = useQuery({
    queryKey: ['market', 'versions', provider, id, category],
    queryFn: ({ signal }) => getVersions(provider as ProviderId, id, { category }, signal),
    enabled: !!provider && detail.isSuccess && !!detail.data,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const flags = useQuery({
    queryKey: ['market', 'flags', provider, id],
    queryFn: () => checkFlags([{ provider: provider as ProviderId, project_id: id }]).catch(() => null),
    enabled: !!provider,
    staleTime: 5 * 60_000,
  });
  const [tab, setTab] = useState<Tab>('overview');

  if (!provider) return <EmptyState>Unknown marketplace source.</EmptyState>;
  if (detail.isPending)
    return (
      <Loading>
        <Skeleton h={360} r={14} />
      </Loading>
    );
  if (detail.error) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;
  const d = detail.data;
  if (!d)
    return (
      <EmptyState
        action={
          <Link to="/market" className="pbtn ol">
            Back to the marketplace
          </Link>
        }
      >
        Item pages need the marketplace update (extension v0.6).
      </EmptyState>
    );
  const vs = versions.data ?? [];
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'overview', label: 'Overview' },
    ...(d.gallery.length ? [{ id: 'gallery' as Tab, label: 'Gallery', n: d.gallery.length }] : []),
    { id: 'versions', label: 'Versions', n: vs.length || undefined },
    { id: 'dependencies', label: 'Dependencies' },
    { id: 'alternatives', label: 'Alternatives' },
    { id: 'reviews', label: 'Reviews' },
  ];
  const flagged = (flags.data ?? []).filter((f) => !f.version_id);

  return (
    <div className="mk mk-item">
      <div className="mk-head">
        <ListingIcon url={d.icon_url} size={72} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h2>{d.title}</h2>
          <p className="mute">{d.description}</p>
          <div className="mk-meta">
            {d.authors.slice(0, 3).map((a) => (
              <Link key={a.id} to={`/market/creators/${provider}/${encodeURIComponent(a.id)}`}>
                {a.name}
              </Link>
            ))}
            <span>
              <Icon name="download" size={14} /> {compactNumber(d.downloads)} downloads
            </span>
            {d.followers != null ? (
              <span>
                <Icon name="star" size={14} /> {compactNumber(d.followers)}
              </span>
            ) : null}
            {d.updated ? <span>Updated {ago(d.updated)}</span> : null}
            <span className="mk-src">{PROVIDER_NAME[provider]}</span>
          </div>
        </div>
      </div>
      {flagged.map((f) => (
        <div key={f.level + f.note} className={`card mk-flag ${f.level}`} role="alert">
          <Icon name="shield" />
          <span>
            <b>
              {f.level === 'malicious'
                ? 'Flagged as malicious'
                : f.level === 'vulnerable'
                  ? 'Known security problem'
                  : 'Deprecated'}
            </b>{' '}
            by this panel's admins. {f.note}
          </span>
        </div>
      ))}
      <div className="mk-body">
        <div className="mk-main">
          <div className="seg" role="tablist" aria-label="Sections">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'on' : undefined}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.n ? <span className="mk-count">{t.n}</span> : null}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={tabs.find((t) => t.id === tab)?.label}>
            {tab === 'overview' ? (
              d.body ? (
                <div className="card">
                  <SafeMarkdown text={d.body} format={d.body_format} />
                </div>
              ) : (
                <EmptyState>The author didn't write a description.</EmptyState>
              )
            ) : tab === 'gallery' ? (
              <Gallery images={d.gallery} />
            ) : tab === 'versions' ? (
              <VersionList versions={versions} />
            ) : tab === 'dependencies' ? (
              <Dependencies provider={provider} versions={vs} />
            ) : tab === 'alternatives' ? (
              <Alternatives provider={provider} detail={d} category={category} />
            ) : (
              <Reviews provider={provider} id={d.project_id} />
            )}
          </div>
        </div>
        <aside className="mk-side">
          <InstallCard
            provider={provider}
            detail={d}
            category={category}
            versions={versions}
            blocked={flagged.some((f) => f.level === 'malicious')}
          />
          <Facts detail={d} category={category} />
          <div className="hdr">
            <AddToCollection provider={provider} id={d.project_id} category={category} />
            <ReportButton kind="listing" target={`${provider}:${d.project_id}`} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function VersionList({ versions }: { versions: ReturnType<typeof useQuery<ListingVersion[] | null>> }) {
  const [open, setOpen] = useState<string | null>(null);
  if (versions.isPending)
    return (
      <Loading>
        <Skeleton h={200} r={14} />
      </Loading>
    );
  if (versions.error) return <ErrorState error={versions.error} onRetry={() => versions.refetch()} />;
  const vs = versions.data ?? [];
  if (!vs.length) return <EmptyState>No versions are published.</EmptyState>;
  return (
    <div className="lst">
      {vs.map((v) => {
        const f = v.files.find((x) => x.primary) ?? v.files[0];
        return (
          <div key={v.id} className="lr" style={{ flexWrap: 'wrap' }}>
            <div className="grow" style={{ minWidth: 200 }}>
              <b>
                {v.name || v.version_number}{' '}
                {v.version_type && v.version_type !== 'release' ? (
                  <span className="chip">{v.version_type}</span>
                ) : null}
              </b>
              <small>
                {v.loaders.map(softwareName).join(', ')} · {summarizeVersions(v.game_versions)}
                {v.date_published ? ` · ${ago(v.date_published)}` : ''}
                {f ? ` · ${bytes(f.size)}` : v.unavailable ? ` · ${v.unavailable}` : ''}
              </small>
            </div>
            {v.changelog ? (
              <button
                type="button"
                className="pbtn ol"
                aria-expanded={open === v.id}
                onClick={() => setOpen(open === v.id ? null : v.id)}
              >
                Changelog
              </button>
            ) : null}
            {open === v.id && v.changelog ? (
              <div style={{ flexBasis: '100%' }}>
                <SafeMarkdown text={v.changelog} />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function summarizeVersions(vs: string[]): string {
  if (!vs.length) return 'any version';
  if (vs.length <= 3) return vs.join(', ');
  return `${vs[0]} – ${vs.at(-1)} (${vs.length})`;
}

function Dependencies({ provider, versions }: { provider: ProviderId; versions: ListingVersion[] }) {
  const latest = versions.find((v) => v.files.length) ?? versions[0];
  const deps = latest?.dependencies ?? [];
  if (!latest) return <EmptyState>No versions are published.</EmptyState>;
  if (!deps.length) return <EmptyState>{latest.version_number} needs nothing else.</EmptyState>;
  const label: Record<string, string> = {
    required: 'Required',
    optional: 'Optional',
    incompatible: 'Incompatible',
    embedded: 'Included',
  };
  return (
    <div className="lst">
      {deps.map((dep) => (
        <div key={`${dep.project_id ?? dep.name ?? 'dep'}:${dep.dependency_type}`} className="lr">
          <span className={`chip mk-dep ${dep.dependency_type}`}>
            {label[dep.dependency_type] ?? dep.dependency_type}
          </span>
          <span className="grow">
            {dep.project_id ? (
              <Link to={`/market/p/${provider}/${encodeURIComponent(dep.project_id)}`}>
                {dep.name || dep.project_id}
              </Link>
            ) : (
              dep.name || 'Unnamed project'
            )}
          </span>
        </div>
      ))}
      <p className="cap" style={{ padding: '8px 14px' }}>
        For {latest.version_number}. Required projects are offered when you install.
      </p>
    </div>
  );
}

function Alternatives({
  provider,
  detail,
  category,
}: {
  provider: ProviderId;
  detail: ListingDetail;
  category: CategoryId;
}) {
  const word = detail.categories.find(
    (c) =>
      ![
        'paper',
        'spigot',
        'bukkit',
        'purpur',
        'folia',
        'fabric',
        'forge',
        'neoforge',
        'quilt',
        'velocity',
      ].includes(c),
  );
  const q = useQuery({
    queryKey: ['market', 'alternatives', provider, detail.project_id, word],
    queryFn: ({ signal }) =>
      searchCatalog(
        provider,
        { category, q: word ?? detail.title.split(/\s+/)[0], sort: 'downloads' },
        signal,
      ),
    staleTime: 10 * 60_000,
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={200} r={14} />
      </Loading>
    );
  const hits = (q.data?.hits ?? [])
    .filter((h) => h.project_id !== detail.project_id && h.slug !== detail.slug)
    .slice(0, 8);
  if (!hits.length) return <EmptyState>No similar projects found.</EmptyState>;
  return (
    <CardGrid>
      {hits.map((h) => (
        <ListingCard key={h.project_id} item={h} provider={provider} category={category} />
      ))}
    </CardGrid>
  );
}

function Facts({ detail, category }: { detail: ListingDetail; category: CategoryId }) {
  const links = Object.entries(detail.links)
    .map(([k, v]) => [k, httpsOnly(v)] as const)
    .filter(([, v]) => v);
  const names: Record<string, string> = {
    page: 'Project page',
    source: 'Source code',
    issues: 'Issues',
    wiki: 'Wiki',
    discord: 'Discord',
  };
  return (
    <section className="card mk-facts" aria-label="Details">
      <h3>Details</h3>
      <dl>
        <dt>Category</dt>
        <dd>{category}</dd>
        {detail.loaders.length ? (
          <>
            <dt>Runs on</dt>
            <dd>{detail.loaders.map(softwareName).join(', ')}</dd>
          </>
        ) : null}
        <dt>Minecraft</dt>
        <dd>{summarizeVersions(detail.game_versions)}</dd>
        {detail.server_side ? (
          <>
            <dt>On servers</dt>
            <dd>{detail.server_side}</dd>
          </>
        ) : null}
        {detail.license?.name || detail.license?.id ? (
          <>
            <dt>License</dt>
            <dd>{detail.license.name || detail.license.id}</dd>
          </>
        ) : null}
        {detail.published ? (
          <>
            <dt>Published</dt>
            <dd>{new Date(detail.published).toLocaleDateString()}</dd>
          </>
        ) : null}
      </dl>
      {links.length ? (
        <ul className="mk-links">
          {links.map(([k, v]) => (
            <li key={k}>
              <a href={v as string} target="_blank" rel="noopener noreferrer nofollow">
                {names[k] ?? k}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function InstallCard({
  provider,
  detail,
  category,
  versions,
  blocked,
}: {
  provider: ProviderId;
  detail: ListingDetail;
  category: CategoryId;
  versions: ReturnType<typeof useQuery<ListingVersion[] | null>>;
  blocked: boolean;
}) {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { targets, pending } = useTargets();
  const servers = useServers();
  const [target, setTarget] = useSelectedTarget(targets, params.get('server'));
  const [override, setOverride] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const tkey = target ? targetKey(target) : '';
  // a different target re-checks compatibility from scratch
  // biome-ignore lint/correctness/useExhaustiveDependencies: tkey is the trigger
  useEffect(() => setOverride(null), [tkey]);
  const vs = versions.data ?? [];
  const compat = useMemo(() => checkCompat(category, vs, target), [category, vs, target]);
  const chosen = override ? (vs.find((v) => v.id === override) ?? null) : compat.best;
  const server = ((servers.data?.data ?? []) as ApiServer[]).find((s) => s.uuid === target?.serverId);
  const strategy = STRATEGY[category];
  const providerName = PROVIDER_NAME[provider];
  // extension v0.7: installs go through the engine (plan → review → durable job); older: the browser installer
  const engine = useQuery({
    queryKey: ['server', target?.serverId ?? '', 'market', 'targets'],
    queryFn: () => getTargets(target?.serverId as string).catch(() => null),
    enabled: !!target,
    staleTime: 60_000,
    retry: false,
  });
  const viaEngine = !!engine.data;
  const [worldMode, setWorldMode] = useState<'new' | 'replace'>('new');

  const installViaEngine = async () => {
    if (!target || !chosen) return;
    setBusy('main');
    try {
      const plan = await planInstall(
        target.serverId,
        target.instance,
        [{ category, provider, project_id: detail.project_id, version_id: chosen.id }],
        category === 'world' ? { replace_world: worldMode === 'replace' } : {},
      );
      if (!plan) return void toastError('The install engine is not available on this server.');
      const job = await reviewPlan({
        server: target.serverId,
        plan,
        title: `Install ${detail.title}`,
        confirmName: target.instanceName ?? target.serverName,
        allowOnRestart: true,
      });
      if (job) toast('Started. Progress shows in the corner.');
    } catch (e) {
      toastError((e as Error).message || 'Planning failed');
    } finally {
      setBusy(null);
    }
  };

  const fix = (f: Fix) => {
    if (f.kind === 'other-version') setOverride(f.versionId);
    if (f.kind === 'new-instance' && target) {
      const u = new URLSearchParams({
        new: 'blank',
        software: f.software,
        ...(f.version ? { version: f.version } : {}),
        name: detail.title,
      });
      nav(`/servers/${target.serverId}/instances?${u}`);
    }
  };

  const install = async () => {
    if (viaEngine) return installViaEngine();
    if (!target || !chosen || !server) return;
    const required = (chosen.dependencies ?? []).filter(
      (d) => d.dependency_type === 'required' && d.project_id,
    );
    const dest = await destination(category, target).catch(() => target.root);
    const ok = await confirmDialog({
      title: `Install ${detail.title}?`,
      message: (
        <span style={{ display: 'block', textAlign: 'left' }}>
          <b>{chosen.name || chosen.version_number}</b> into <b>{target.instanceName ?? target.serverName}</b>
          <br />
          <span className="mono">{dest}</span>
          <br />
          {strategy === 'properties_set'
            ? 'Players get the pack when they join; the server only advertises its download link and checksum.'
            : `The server downloads it from ${providerName} and checks it against ${providerName}'s checksum.`}{' '}
          Restart the server to apply it.
        </span>
      ),
      confirmLabel: 'Install',
      checkbox: required.length
        ? {
            label: `Also install ${required.length} required ${required.length === 1 ? 'dependency' : 'dependencies'}`,
            value: true,
          }
        : undefined,
    });
    if (!ok) return;
    setBusy('main');
    try {
      const r = await installVersion({
        category,
        provider,
        providerName,
        version: chosen,
        target,
        canDelete: can(server, 'files.delete'),
      });
      if (!r.ok) return void toastError(r.reason);
      toast(
        `${detail.title} installed${strategy === 'properties_set' ? '' : ' and verified'}. Restart the server to apply it.`,
      );
      if (ok.checked && required.length) {
        for (const dep of required) {
          setBusy(dep.project_id ?? null);
          const dvs = await getVersions(provider, dep.project_id as string, { category }).catch(() => null);
          const dc = checkCompat(category, dvs ?? [], target);
          const name = dep.name || dep.project_id;
          if (!dc.best) {
            toastError(`Couldn't find a compatible version of ${name}: ${dc.reasons[0] ?? 'no versions'}`);
            continue;
          }
          const dr = await installVersion({
            category,
            provider,
            providerName,
            version: dc.best,
            target,
            canDelete: can(server, 'files.delete'),
          });
          if (dr.ok) toast(`Dependency ${name} installed.`);
          else if (!/already in/.test(dr.reason)) toastError(`${name}: ${dr.reason}`);
        }
      }
      void qc.invalidateQueries({ queryKey: ['server', target.serverId, 'files'] });
    } catch (e) {
      toastError((e as Error).message || 'Install failed');
    } finally {
      setBusy(null);
    }
  };

  const file = chosen ? (chosen.files.find((f) => f.primary) ?? chosen.files[0]) : null;
  return (
    <section className="card mk-install" aria-label="Install">
      <h3>Install</h3>
      {pending ? (
        <Skeleton h={34} r={10} />
      ) : targets.length ? (
        <TargetPicker targets={targets} value={target} onChange={setTarget} label="Into" />
      ) : (
        <p className="cap">You have no server you can add files to.</p>
      )}
      {versions.isPending ? (
        <Skeleton h={60} r={10} />
      ) : versions.error ? (
        <p className="bad">Versions could not be loaded.</p>
      ) : (
        <>
          <div className="mk-compat-row">
            <CompatBadge status={override && chosen ? 'compatible' : compat.status} />
            {override && chosen ? (
              <small className="mute">You picked {chosen.version_number} yourself.</small>
            ) : null}
          </div>
          {!override
            ? compat.reasons.map((r) => (
                <p key={r} className="cap">
                  {r}
                </p>
              ))
            : null}
          {!override && compat.fixes.length ? (
            <div className="mk-fixes">
              {compat.fixes
                .filter((f) => f.kind === 'other-version' || f.kind === 'new-instance')
                .map((f) => (
                  <button key={f.label} type="button" className="pbtn ol" onClick={() => fix(f)}>
                    {f.label}
                  </button>
                ))}
            </div>
          ) : null}
          {chosen && file ? (
            <p className="cap">
              {chosen.version_number} · {bytes(file.size)} · {summarizeVersions(chosen.game_versions)}
            </p>
          ) : null}
        </>
      )}
      {category === 'world' && viaEngine ? (
        <fieldset className="mk-radio">
          <legend className="cap">Where should the world go?</legend>
          <label className="mk-check">
            <input
              type="radio"
              name="world-mode"
              checked={worldMode === 'new'}
              onChange={() => setWorldMode('new')}
            />
            <span>Add it as a new world folder (your current world stays)</span>
          </label>
          <label className="mk-check">
            <input
              type="radio"
              name="world-mode"
              checked={worldMode === 'replace'}
              onChange={() => setWorldMode('replace')}
            />
            <span>Replace the current world (a backup is made first)</span>
          </label>
        </fieldset>
      ) : null}
      {strategy === 'engine' && !viaEngine ? (
        <p className="cap">
          Installing {category === 'world' ? 'worlds' : category === 'modpack' ? 'modpacks' : 'this'} needs
          the next marketplace update (it makes a restore point first).
        </p>
      ) : null}
      <button
        type="button"
        className="pbtn wh mk-install-btn"
        disabled={
          !target ||
          !chosen ||
          !server ||
          !!busy ||
          blocked ||
          (strategy === 'engine' && !viaEngine) ||
          versions.isPending
        }
        onClick={() => void install()}
      >
        {busy ? 'Installing…' : blocked ? 'Blocked by the admins' : 'Install'}
      </button>
      {target ? (
        <p className="cap">
          <Link to={`/servers/${target.serverId}/${target.instance ? 'instances' : 'files'}`}>
            Open {target.instanceName ?? target.serverName}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export type { TargetProfile };

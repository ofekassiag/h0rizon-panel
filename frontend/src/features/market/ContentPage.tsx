import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ServerAddons } from '@/features/addons/AddonsPage';
import { useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import {
  checkUpdates,
  diagnose,
  type EngineTarget,
  getInstalled,
  getTargets,
  type InstalledItem,
  type Plan,
  planRemove,
  planUpdate,
  putContentSettings,
  reconcile,
  rollbackJob,
} from '@/lib/marketEngine';
import { appliedPreset, planPreset } from '@/lib/marketPresets';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { useMarketJobs } from '@/stores/marketJobs';
import { toast, toastError } from '@/stores/toast';
import { CompatBadge, itemPath, ListingIcon, PROVIDER_NAME } from './components';
import { reviewPlan } from './engineUi';
import { presetPath } from './presets/PresetCards';

/**
 * A server's Content tab (MARKETPLACE_PLAN.md §6, §7 Phase 4): what the marketplace installed on each instance, with
 * updates (channels + pins, §13 #7), scheduled updates (#8), removal, a scan that adopts files installed by hand, a
 * crash check (#2) and links to compatible content. Needs extension v0.7; older extensions get the Add-ons browser.
 */
export function ContentPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  const targets = useQuery({
    queryKey: ['server', id, 'market', 'targets'],
    queryFn: () => getTargets(id).catch(() => null),
    enabled: !!server.data && !server.data.is_suspended,
    staleTime: 30_000,
    retry: false,
  });
  if (server.isPending || (targets.isPending && !server.data?.is_suspended))
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!targets.data) return <ServerAddons id={id} />;
  if (!targets.data.length)
    return <EmptyState>This server has no installed instance to add content to yet.</EmptyState>;
  return <Content server={server.data as ApiServer} targets={targets.data} />;
}

const tkey = (t: EngineTarget) => t.instance ?? '';

function Content({ server, targets }: { server: ApiServer; targets: EngineTarget[] }) {
  const id = server.uuid;
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [sel, setSel] = useState(() =>
    tkey(
      targets.find((t) => t.instance === params.get('instance')) ??
        targets.find((t) => t.active) ??
        (targets[0] as EngineTarget),
    ),
  );
  const target = targets.find((t) => tkey(t) === sel) ?? (targets[0] as EngineTarget);
  const slug = target.instance;
  const key = ['server', id, 'market', 'installed', slug ?? ''];
  const installed = useQuery({ queryKey: key, queryFn: () => getInstalled(id, slug), retry: false });
  const track = useMarketJobs((s) => s.track);
  const canWrite = can(server, 'files.create');
  const canDelete = can(server, 'files.delete');
  const where = target.name || target.instance || server.name;

  const refresh = () => void qc.invalidateQueries({ queryKey: ['server', id, 'market'] });
  const run = async (make: () => Promise<Plan | null>, title: string) => {
    try {
      const plan = await make();
      if (!plan) return void toastError('The install engine is not available on this server.');
      const job = await reviewPlan({ server: id, plan, title, confirmName: where, allowOnRestart: true });
      if (job) toast('Started. Progress shows in the corner.');
    } catch (e) {
      toastError((e as Error).message);
    }
  };
  const scan = useMutation({
    mutationFn: () => reconcile(id, slug),
    onSuccess: (d) => {
      if (d) qc.setQueryData(key, d);
      toast('Scanned.');
    },
    onError: (e) => toastError((e as Error).message),
  });
  const updates = useMutation({
    mutationFn: () => checkUpdates(id, slug),
    onSuccess: (u) => {
      toast(
        u?.length ? `${u.length} update${u.length === 1 ? '' : 's'} available.` : 'Everything is up to date.',
      );
      refresh();
    },
    onError: (e) => toastError((e as Error).message),
  });
  const settings = useMutation({
    mutationFn: (s: { channel?: 'release' | 'beta'; pins?: Record<string, boolean> }) =>
      putContentSettings(id, slug, s),
    onSuccess: refresh,
    onError: (e) => toastError((e as Error).message),
  });
  const [problems, setProblems] = useState<Awaited<ReturnType<typeof diagnose>> | undefined>(undefined);
  const check = useMutation({
    mutationFn: () => diagnose(id, slug),
    onSuccess: (r) => setProblems(r),
    onError: (e) => toastError((e as Error).message),
  });

  const data = installed.data;
  const withUpdate = (data?.items ?? []).filter((i) => i.update && !i.pinned);
  const flagged = (data?.items ?? []).filter((i) => i.flag);
  const browse = `server=${encodeURIComponent(`${id}|${slug ?? ''}`)}`;

  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Content</h2>
          <p className="mute">
            Plugins, mods and packs on {where}
            {target.software ? ` (${target.software}${target.version ? ` ${target.version}` : ''})` : ''}.
          </p>
        </div>
        {targets.length > 1 ? (
          <Select
            aria-label="Instance"
            value={sel}
            onChange={setSel}
            options={targets.map((t) => ({
              value: tkey(t),
              label: `${t.name || t.instance}${t.active ? ' · active' : ''}`,
            }))}
          />
        ) : null}
      </div>
      {flagged.map((i) => (
        <div key={i.path} className={`card mk-flag ${i.flag?.level}`} role="alert">
          <Icon name="shield" />
          <span className="grow">
            <b>{i.title || i.path}</b>:{' '}
            {i.flag?.level === 'malicious'
              ? 'flagged as malicious'
              : i.flag?.level === 'vulnerable'
                ? 'has a known security problem'
                : 'is deprecated'}
            . {i.flag?.note}
          </span>
          {i.update && canWrite ? (
            <button
              type="button"
              className="pbtn wh"
              onClick={() => void run(() => planUpdate(id, slug, [i.path]), `Update ${i.title || i.path}`)}
            >
              Update
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="pbtn dng"
              onClick={() => void run(() => planRemove(id, slug, [i.path]), `Remove ${i.title || i.path}`)}
            >
              Remove
            </button>
          ) : null}
        </div>
      ))}
      <div className="hdr mk-filters">
        <nav className="mk-cats" aria-label="Browse compatible content">
          <span className="cap">Browse for {where}:</span>
          {[
            ['plugin', 'Plugins'],
            ['mod', 'Mods'],
            ['datapack', 'Datapacks'],
            ['resourcepack', 'Resource packs'],
            ['world', 'Worlds'],
            ['modpack', 'Modpacks'],
          ].map(([c, l]) => (
            <Link key={c} className="chip" to={`/market/c/${c}?${browse}`}>
              {l}
            </Link>
          ))}
        </nav>
      </div>
      <div className="hdr">
        <button
          type="button"
          className="pbtn ol"
          disabled={updates.isPending}
          onClick={() => updates.mutate()}
        >
          <Icon name="refresh" size={14} /> {updates.isPending ? 'Checking…' : 'Check for updates'}
        </button>
        {withUpdate.length && canWrite ? (
          <button
            type="button"
            className="pbtn wh"
            onClick={() =>
              void run(
                () =>
                  planUpdate(
                    id,
                    slug,
                    withUpdate.map((i) => i.path),
                  ),
                `Update ${withUpdate.length} item(s)`,
              )
            }
          >
            Update all ({withUpdate.length})
          </button>
        ) : null}
        <button type="button" className="pbtn ol" disabled={scan.isPending} onClick={() => scan.mutate()}>
          <Icon name="search" size={14} /> {scan.isPending ? 'Scanning…' : 'Scan files'}
        </button>
        <button type="button" className="pbtn ol" disabled={check.isPending} onClick={() => check.mutate()}>
          <Icon name="help" size={14} /> {check.isPending ? 'Checking…' : 'Check for problems'}
        </button>
        <Link to="/market/publish?new=1" className="pbtn ol">
          Save as preset
        </Link>
        <div className="grow" />
        {data ? (
          <Select
            aria-label="Update channel"
            value={data.channel}
            onChange={(v) => settings.mutate({ channel: v as 'release' | 'beta' })}
            options={[
              { value: 'release', label: 'Stable updates only' },
              { value: 'beta', label: 'Include betas' },
            ]}
          />
        ) : null}
      </div>
      <AppliedPreset server={id} target={slug} where={where} />
      {problems !== undefined ? <Problems server={id} result={problems} onTrack={track} /> : null}
      {installed.isPending ? (
        <Loading>
          <Skeleton h={200} r={14} />
        </Loading>
      ) : installed.error ? (
        <ErrorState error={installed.error} onRetry={() => installed.refetch()} />
      ) : !data?.items.length && !data?.unknown.length ? (
        <EmptyState>
          Nothing installed from the marketplace yet. Browse above, or scan to pick up files you added
          yourself.
        </EmptyState>
      ) : (
        <>
          {data?.items.length ? (
            <section className="lst" aria-label="Installed">
              {data.items.map((i) => (
                <InstalledRow
                  key={i.path}
                  item={i}
                  canWrite={canWrite}
                  canDelete={canDelete}
                  onUpdate={() =>
                    void run(() => planUpdate(id, slug, [i.path]), `Update ${i.title || i.path}`)
                  }
                  onRemove={() =>
                    void run(() => planRemove(id, slug, [i.path]), `Remove ${i.title || i.path}`)
                  }
                  onPin={(pinned) => settings.mutate({ pins: { [i.path]: pinned } })}
                />
              ))}
            </section>
          ) : null}
          {data?.unknown.length ? (
            <section className="card" aria-label="Not from the marketplace">
              <h3>Not recognised ({data.unknown.length})</h3>
              <p className="cap">
                These files weren't installed from the marketplace and didn't match any known project. They're
                left alone.
              </p>
              <ul className="mk-plan-list">
                {data.unknown.map((u) => (
                  <li key={u.path}>
                    <span className="mono">{u.path}</span> <small className="mute">{bytes(u.size)}</small>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function InstalledRow({
  item,
  canWrite,
  canDelete,
  onUpdate,
  onRemove,
  onPin,
}: {
  item: InstalledItem;
  canWrite: boolean;
  canDelete: boolean;
  onUpdate: () => void;
  onRemove: () => void;
  onPin: (pinned: boolean) => void;
}) {
  return (
    <div className="lr" style={{ flexWrap: 'wrap' }}>
      <ListingIcon url={item.icon_url} size={32} />
      <div className="grow" style={{ minWidth: 180 }}>
        <b>
          <Link to={itemPath(item.provider, item.project_id, item.category)}>
            {item.title || item.path.split('/').pop()}
          </Link>
        </b>
        <small>
          {item.version_number} · {item.category} · {PROVIDER_NAME[item.provider] ?? item.provider}
          {item.origin === 'adopted'
            ? ' · found on disk'
            : item.origin === 'preset'
              ? ' · from a preset'
              : ''}
          {item.installed_at ? ` · ${ago(item.installed_at)}` : ''}
        </small>
      </div>
      {item.update ? <CompatBadge status="outdated" /> : null}
      {item.update ? <small className="mute">{item.latest_version_number}</small> : null}
      {canWrite ? (
        <button
          type="button"
          className="pbtn ol"
          aria-pressed={!!item.pinned}
          onClick={() => onPin(!item.pinned)}
          title="A pinned item is never updated"
        >
          <Icon name="lock" size={14} /> {item.pinned ? 'Pinned' : 'Pin'}
        </button>
      ) : null}
      {item.update && !item.pinned && canWrite ? (
        <button type="button" className="pbtn wh" onClick={onUpdate}>
          Update
        </button>
      ) : null}
      {canDelete ? (
        <button type="button" className="pbtn dng" onClick={onRemove}>
          Remove
        </button>
      ) : null}
    </div>
  );
}

function Problems({
  server,
  result,
  onTrack,
}: {
  server: string;
  result: Awaited<ReturnType<typeof diagnose>>;
  onTrack: (server: string, job: import('@/lib/marketEngine').Job) => void;
}) {
  if (!result) return <p className="cap">The problem check needs the marketplace update.</p>;
  if (!result.findings.length)
    return (
      <div className="card" role="status">
        No known problems in the latest log.
      </div>
    );
  return (
    <section className="card mk-flag" role="alert" aria-label="Problems found">
      <div className="grow">
        <b>Found in the latest log</b>
        <ul className="mk-plan-list">
          {result.findings.map((f) => (
            <li key={f.kind + f.text}>{f.text}</li>
          ))}
        </ul>
      </div>
      {result.rollback_job ? (
        <button
          type="button"
          className="pbtn wh"
          onClick={async () => {
            try {
              const j = await rollbackJob(server, result.rollback_job as string);
              if (j) onTrack(server, j);
              toast('Rolling back the last install…');
            } catch (e) {
              toastError((e as Error).message);
            }
          }}
        >
          Roll back the last install
        </button>
      ) : null}
    </section>
  );
}

/** The preset this instance carries (§8.5): update available, and drift since it was applied (§13 #15). */
function AppliedPreset({ server, target, where }: { server: string; target: string | null; where: string }) {
  const q = useQuery({
    queryKey: ['server', server, 'market', 'applied', target ?? ''],
    queryFn: () => appliedPreset(server, target).catch(() => null),
    retry: false,
  });
  const a = q.data;
  if (!a) return null;
  const edited = a.drift.filter((d) => d.state !== 'unchanged');
  const update = async () => {
    try {
      const r = await planPreset(server, {
        preset: a.preset_slug,
        version: a.latest_version,
        mode: 'update',
        target,
        optional: [],
      });
      const job = await reviewPlan({
        server,
        plan: r.plan,
        title: `Update ${a.preset_name} to ${a.latest_version}`,
        confirmName: where,
        allowOnRestart: true,
      });
      if (job) toast('Updating the preset. Files you changed are kept.');
    } catch (e) {
      toastError((e as Error).message);
    }
  };
  return (
    <section className="card mk-applied" aria-label="Preset">
      <div className="hdr">
        <div>
          <b>
            Built from <Link to={presetPath(a.preset_slug)}>{a.preset_name}</Link> {a.version}
          </b>
          <small className="mute" style={{ display: 'block' }}>
            {edited.length
              ? `${edited.length} file${edited.length === 1 ? '' : 's'} changed since the preset was applied; updates keep them.`
              : 'No preset files changed since it was applied.'}
          </small>
        </div>
        {a.update ? (
          <button type="button" className="pbtn wh" onClick={() => void update()}>
            Update to {a.latest_version}
          </button>
        ) : null}
      </div>
      {edited.length ? (
        <details>
          <summary className="cap">What changed</summary>
          <ul className="mk-plan-list">
            {edited.map((d) => (
              <li key={d.path}>
                <span className="mono">{d.path}</span> {d.state === 'missing' ? '(deleted)' : '(edited)'}
              </li>
            ))}
          </ul>
          <p className="cap">
            Want to share your changes? <Link to="/market/publish?new=1">Save this instance as a preset</Link>
            .
          </p>
        </details>
      ) : null}
    </section>
  );
}

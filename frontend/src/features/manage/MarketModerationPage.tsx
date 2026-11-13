import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { presetPath } from '@/features/market/presets/PresetCards';
import { PresetDiffView } from '@/features/market/presets/PresetDiffView';
import { useAccount } from '@/lib/api/queries';
import type { ProviderId } from '@/lib/market';
import {
  type FeaturedRow,
  type FlagRow,
  getFeatured,
  getFlagRows,
  putFeatured,
  putFlagRows,
} from '@/lib/marketCatalog';
import {
  getQueue,
  moderatePreset,
  moderatePublisher,
  type QueueData,
  resolveReport,
} from '@/lib/marketPresets';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';

type Tab = 'queue' | 'featured' | 'flags';

/**
 * Marketplace moderation (`/manage/market`, admins; MARKETPLACE_PLAN.md Phase 7): review submitted presets and
 * reports, curate the featured rail, and flag dangerous provider projects or versions (§13 #17). Each section
 * feature-detects its extension version.
 */
export function MarketModerationPage() {
  const account = useAccount();
  const u = account.data;
  const isAdmin = !!u?.admin || (u?.role?.admin_permissions?.length ?? 0) > 0;
  const [tab, setTab] = useState<Tab>('queue');
  if (account.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (!isAdmin) return <EmptyState>Only panel admins can moderate the marketplace.</EmptyState>;
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Marketplace moderation</h2>
          <p className="mute">Submitted presets, reports, the featured rail and security flags.</p>
        </div>
      </div>
      <div className="seg" role="tablist" aria-label="Moderation">
        {(
          [
            ['queue', 'Queue'],
            ['featured', 'Featured'],
            ['flags', 'Security flags'],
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
        {tab === 'queue' ? <Queue /> : tab === 'featured' ? <Featured /> : <Flags />}
      </div>
    </div>
  );
}

function Queue() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['market', 'admin', 'queue'], queryFn: getQueue, retry: false });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['market', 'admin', 'queue'] });
  const act = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      toast('Done.');
      refresh();
    },
    onError: (e) => toastError((e as Error).message),
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={240} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return <EmptyState>The moderation queue needs the marketplace update (extension v0.9).</EmptyState>;
  const d: QueueData = q.data;
  const reason = (title: string) =>
    promptDialog({
      title,
      input: {
        label: 'Reason (the author sees it)',
        value: '',
        validate: (v) => (v.trim().length >= 3 ? null : 'Give a short reason'),
      },
    });
  return (
    <div className="mk">
      <h3>Presets waiting for review ({d.presets.length})</h3>
      {!d.presets.length ? <EmptyState>Nothing to review.</EmptyState> : null}
      {d.presets.map((s) => (
        <section key={`${s.preset.id}:${s.version}`} className="card mk-form" aria-label={s.preset.name}>
          <div className="hdr">
            <div>
              <b>
                <Link to={presetPath(s.preset.slug)}>{s.preset.name}</Link> {s.version}
              </b>
              <small className="mute" style={{ display: 'block' }}>
                by {s.preset.publisher.name} · submitted {ago(s.submitted_at)} ·{' '}
                {s.manifest.components.length} components · {s.manifest.files?.length ?? 0} files
              </small>
            </div>
            <button
              type="button"
              className="pbtn wh"
              onClick={() => act.mutate(() => moderatePreset(s.preset.id, 'approve'))}
            >
              Approve
            </button>
            <button
              type="button"
              className="pbtn ol"
              onClick={async () => {
                const r = await reason(`Reject ${s.preset.name}?`);
                if (r) act.mutate(() => moderatePreset(s.preset.id, 'reject', r));
              }}
            >
              Reject
            </button>
            <button
              type="button"
              className="pbtn ol"
              title="After booting it yourself"
              onClick={() => act.mutate(() => moderatePreset(s.preset.id, 'verify-build'))}
            >
              Mark verified build
            </button>
            {!s.preset.publisher.verified ? (
              <button
                type="button"
                className="pbtn ol"
                onClick={() => act.mutate(() => moderatePublisher(s.preset.publisher.uuid, 'verify'))}
              >
                Verify publisher
              </button>
            ) : null}
          </div>
          {s.changelog ? <p className="cap">{s.changelog}</p> : null}
          <details>
            <summary>Contents</summary>
            <PresetDiffView
              diff={{
                software: {
                  from: null,
                  to: `${s.manifest.software.id} ${s.manifest.software.version}`,
                  compatible: true,
                },
                components: s.manifest.components.map((c) => ({
                  id: c.id,
                  title: c.title ?? c.project,
                  category: c.category,
                  action: 'add',
                  required: c.required,
                })),
                files: (s.manifest.files ?? []).map((f) => ({
                  path: f.path,
                  action: f.mode === 'replace' ? 'replace' : 'merge',
                  user_edited: false,
                })),
                properties: Object.entries(s.manifest.properties ?? {}).map(([key, to]) => ({
                  key,
                  from: null,
                  to,
                })),
                world: { action: s.manifest.world ? 'add' : 'keep' },
                kept: [],
              }}
            />
            {(s.manifest.files ?? []).map((f) => (
              <details key={f.path}>
                <summary className="mono">{f.path}</summary>
                <pre className="mk-pre">{f.content ?? ''}</pre>
              </details>
            ))}
          </details>
        </section>
      ))}
      <h3>Reports ({d.reports.length})</h3>
      {!d.reports.length ? <EmptyState>No open reports.</EmptyState> : null}
      <div className="lst">
        {d.reports.map((r) => (
          <div key={r.id} className="lr" style={{ flexWrap: 'wrap' }}>
            <div className="grow" style={{ minWidth: 220 }}>
              <b>
                {r.reason} · {r.target_kind} <span className="mono">{r.target_ref}</span>
              </b>
              <small>
                by {r.reporter_name} · {ago(r.created_at)}
                {r.body ? ` · ${r.body}` : ''}
              </small>
            </div>
            {r.target_kind === 'preset' ? (
              <button
                type="button"
                className="pbtn dng"
                onClick={async () => {
                  const why = await reason('Remove this preset?');
                  if (why)
                    act.mutate(async () => {
                      const card = await import('@/lib/marketPresets').then((m) => m.getPreset(r.target_ref));
                      if (card) await moderatePreset(card.id, 'remove', why);
                      await resolveReport(r.id, `removed: ${why}`);
                    });
                }}
              >
                Remove preset
              </button>
            ) : null}
            {r.target_kind === 'publisher' ? (
              <button
                type="button"
                className="pbtn dng"
                onClick={async () => {
                  const why = await reason('Suspend this publisher?');
                  if (why)
                    act.mutate(async () => {
                      await moderatePublisher(r.target_ref, 'suspend', why);
                      await resolveReport(r.id, `suspended: ${why}`);
                    });
                }}
              >
                Suspend publisher
              </button>
            ) : null}
            <button
              type="button"
              className="pbtn ol"
              onClick={async () => {
                const res = await promptDialog({
                  title: 'Close this report',
                  input: { label: 'What you did', value: 'No action needed' },
                });
                if (res) act.mutate(() => resolveReport(r.id, res));
              }}
            >
              Close
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const PROVIDERS: { value: ProviderId; label: string }[] = [
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'hangar', label: 'Hangar' },
  { value: 'curseforge', label: 'CurseForge' },
];

/** Generic replace-all list editor for featured rows and flags. */
function RowsEditor<T extends { provider: ProviderId; project_id: string }>({
  load,
  save,
  queryKey,
  blank,
  columns,
  intro,
}: {
  load: () => Promise<T[] | null>;
  save: (rows: T[]) => Promise<void>;
  queryKey: string;
  blank: T;
  columns: (row: T, set: (patch: Partial<T>) => void) => React.ReactNode;
  intro: string;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['market', 'admin', queryKey], queryFn: load, retry: false });
  const [rows, setRows] = useState<T[] | null>(null);
  const cur = rows ?? q.data ?? [];
  const m = useMutation({
    mutationFn: () => save(cur.filter((r) => r.project_id.trim())),
    onSuccess: () => {
      toast('Saved.');
      setRows(null);
      void qc.invalidateQueries({ queryKey: ['market'] });
    },
    onError: (e) => toastError((e as Error).message),
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={200} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data === null) return <EmptyState>This needs the marketplace update (extension v0.6).</EmptyState>;
  const set = (i: number) => (patch: Partial<T>) =>
    setRows(cur.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  return (
    <div className="mk">
      <p className="cap">{intro}</p>
      <div className="lst">
        {cur.map((r, i) => (
          <div
            key={`${r.provider}:${r.project_id}:${(r as { id?: string }).id ?? ''}`}
            className="lr"
            style={{ flexWrap: 'wrap' }}
          >
            <Select
              aria-label="Source"
              value={r.provider}
              onChange={(v) => set(i)({ provider: v as ProviderId } as Partial<T>)}
              options={PROVIDERS}
            />
            <input
              className="inp mono"
              aria-label="Project id or slug"
              value={r.project_id}
              onChange={(e) => set(i)({ project_id: e.target.value.trim() } as Partial<T>)}
              placeholder="project id or slug"
            />
            {columns(r, set(i))}
            <button
              type="button"
              className="pbtn dng"
              aria-label="Remove row"
              onClick={() => setRows(cur.filter((_, n) => n !== i))}
            >
              <Icon name="trash" size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="hdr">
        <button type="button" className="pbtn ol" onClick={() => setRows([...cur, { ...blank }])}>
          <Icon name="plus" size={14} /> Add
        </button>
        <div className="grow" />
        {rows ? (
          <button type="button" className="pbtn ol" onClick={() => setRows(null)}>
            Undo changes
          </button>
        ) : null}
        <button type="button" className="pbtn wh" disabled={!rows || m.isPending} onClick={() => m.mutate()}>
          Save
        </button>
      </div>
    </div>
  );
}

function Featured() {
  return (
    <RowsEditor<FeaturedRow>
      queryKey="featured"
      load={getFeatured}
      save={putFeatured}
      blank={{ section: 'featured', provider: 'modrinth', project_id: '', position: 0, note: '' }}
      intro="Shown first on the marketplace home. Section “featured” appears on every category's home; a category id (plugin, mod…) only there."
      columns={(r, set) => (
        <>
          <input
            className="inp"
            aria-label="Section"
            value={r.section}
            onChange={(e) => set({ section: e.target.value.trim() })}
            style={{ width: 110 }}
          />
          <input
            className="inp"
            aria-label="Position"
            type="number"
            min={0}
            max={10000}
            value={r.position}
            onChange={(e) => set({ position: Number(e.target.value) || 0 })}
            style={{ width: 80 }}
          />
          <input
            className="inp grow"
            aria-label="Note"
            value={r.note ?? ''}
            maxLength={500}
            onChange={(e) => set({ note: e.target.value })}
            placeholder="note (admins only)"
          />
        </>
      )}
    />
  );
}

function Flags() {
  return (
    <RowsEditor<FlagRow>
      queryKey="flags"
      load={getFlagRows}
      save={async (rows) => {
        if (
          rows.some((r) => r.level === 'malicious') &&
          !(await confirmDialog({
            title: 'Block these for everyone?',
            message:
              'Items flagged “malicious” can no longer be installed, and servers that have them see a red warning.',
            confirmLabel: 'Save flags',
            danger: true,
          }))
        )
          throw new Error('Not saved.');
        await putFlagRows(rows);
      }}
      blank={{ provider: 'modrinth', project_id: '', version_id: null, level: 'vulnerable', note: '' }}
      intro="Warn about (or block) a project or one version. Leave the version empty to flag every version. Servers with a flagged item see a banner with update or remove."
      columns={(r, set) => (
        <>
          <input
            className="inp mono"
            aria-label="Version id (optional)"
            value={r.version_id ?? ''}
            onChange={(e) => set({ version_id: e.target.value.trim() || null })}
            placeholder="version (all)"
            style={{ width: 140 }}
          />
          <Select
            aria-label="Level"
            value={r.level}
            onChange={(v) => set({ level: v as FlagRow['level'] })}
            options={[
              { value: 'malicious', label: 'Malicious (blocks installs)' },
              { value: 'vulnerable', label: 'Vulnerable' },
              { value: 'deprecated', label: 'Deprecated' },
            ]}
          />
          <input
            className="inp grow"
            aria-label="Note shown to users"
            value={r.note}
            maxLength={500}
            onChange={(e) => set({ note: e.target.value })}
            placeholder="what's wrong, what to do"
          />
        </>
      )}
    />
  );
}

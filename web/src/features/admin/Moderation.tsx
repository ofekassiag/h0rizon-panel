// Admin › Marketplace › Moderation (/manage/market): unified moderation & security console blending the
// All Servers fleet table + right-hand FocusSheet drawer, New Server Dialog review cards, Homepage status
// banner, and Marketplace Discover/Browse aesthetics. Merges Security Flags into Moderation alongside
// Submissions (with automated flag scans + J/K/A/↑/↓ review), Reports, Blocked add-ons, and Audit log.

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import { checkFlags, getDetail, httpsOnly } from '@h0/core/marketCatalog';
import { hueOf, softwareName } from '@h0/core/marketCompat';
import {
  type AuditEntry,
  type BlockedItem,
  blockListing,
  getAudit,
  getModeration,
  type Manifest,
  type ManifestComponent,
  moderatePreset,
  moderatePublisher,
  PresetError,
  resolveReport,
  unblockListing,
} from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import { Button, EmptyState, Field, Icon, Input, Menu, RichDialog, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import { itemRouteId } from '@/features/market/Fused';
import { modKey } from '@/features/market/modCount';
import { adminKey, h0json, type MarketReport, marketAdmin, type QueueItem, useMarketQueueData } from './api';
import { Drawer, DrawerContent } from './ui-shad/drawer';
import './adminModeration.css';

type Tab = 'submissions' | 'reports' | 'flags' | 'blocked' | 'audit';
type FlagLevel = 'malicious' | 'vulnerable' | 'deprecated';
interface FlagRow {
  provider: string;
  project_id: string;
  version_id: string | null;
  level: FlagLevel;
  note: string;
}
type Decision = 'approve' | 'hide' | 'reject';

const FLAGS_URL = '/api/admin/h0rizon/market/flags';
const flagsKey = ['admin', 'market', 'flags'] as const;
const auditKey = ['admin', 'market', 'audit'] as const;
const PROVIDERS = new Set(['modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher']);
const FLAG_PROVIDERS: { value: string; label: string }[] = [
  { value: 'modrinth', label: 'Modrinth' },
  { value: 'hangar', label: 'Hangar' },
  { value: 'curseforge', label: 'CurseForge' },
  { value: 'ftb', label: 'FTB' },
  { value: 'atlauncher', label: 'ATLauncher' },
];
const FLAG_LEVELS: { value: FlagLevel; label: string; tone: string; effect: string }[] = [
  {
    value: 'malicious',
    label: 'Malicious',
    tone: 'bad',
    effect: 'Hard-blocks installation across all servers',
  },
  {
    value: 'vulnerable',
    label: 'Vulnerable',
    tone: 'warn',
    effect: 'Shows a security warning before install',
  },
  {
    value: 'deprecated',
    label: 'Deprecated',
    tone: '',
    effect: 'Shows a deprecation notice in plans & lists',
  },
];

const DECISIONS: { id: Decision; title: string; sub: string; tone: string; icon: 'check' | 'eye' | 'x' }[] = [
  { id: 'approve', title: 'Approve', sub: 'Goes live now and updates installs', tone: 'ok', icon: 'check' },
  {
    id: 'hide',
    title: 'Hide',
    sub: 'Off the marketplace; the publisher keeps it',
    tone: '',
    icon: 'eye',
  },
  { id: 'reject', title: 'Reject', sub: 'Sent back with your reason', tone: 'bd', icon: 'x' },
];
const QUICK = ['Missing description', 'Secrets included', 'Broken on this version', 'Not original'];
const KIND = { preset: 'Preset', bundle: 'Bundle' } as const;
const REASON: Record<string, string> = {
  malware: 'Malware',
  broken: 'Broken',
  spam: 'Spam',
  inappropriate: 'Not OK here',
  copyright: 'Copyright',
  other: 'Other',
};

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const isUpdate = (q: QueueItem) => !!q.preset.version && q.preset.version !== q.version;
const errText = (e: unknown) => (e instanceof PresetError || e instanceof Error ? e.message : String(e));
const reportsFor = (q: QueueItem, reports: MarketReport[]) =>
  reports.filter(
    (r) => r.target_kind === 'preset' && (r.target_ref === q.preset.id || r.target_ref === q.preset.slug),
  );

function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return d === 1 ? '1 day ago' : `${d} days ago`;
}

const hours = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 60
    ? `${m} min`
    : m < 48 * 60
      ? `${Math.floor(m / 60)} h ${m % 60} m`
      : `${Math.round(m / 1440)} days`;
};

function tileBg(name: string, cover: string | null): CSSProperties {
  if (cover)
    return { backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center' };
  const h = hueOf(name);
  return { background: `linear-gradient(135deg,hsl(${h} 55% 44%),hsl(${(h + 38) % 360} 50% 28%))` };
}

function Tile({ p, className = 'amx-tile' }: { p: QueueItem['preset']; className?: string }) {
  const cover = httpsOnly(p.cover_url);
  return (
    <span className={className} style={tileBg(p.name, cover)}>
      {cover ? null : <Icon name={p.kind === 'bundle' ? 'box' : 'layers'} size={18} />}
    </span>
  );
}

/** 6×6 mirrored pixel identicon for blocked items without a provider icon. */
function Px({ name, size = 40, r = 10 }: { name: string; size?: number; r?: number }) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h >>>= 0;
  const cells: [number, number][] = [];
  for (let y = 0; y < 6; y++)
    for (let x = 0; x < 3; x++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      if (h % 100 < 52) cells.push([x, y], [5 - x, y]);
    }
  const hue = hueOf(name);
  const bg = `hsl(${hue} 45% 16%)`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="-1 -1 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ borderRadius: r, background: bg, flex: 'none' }}
    >
      <rect x={-1} y={-1} width={8} height={8} fill={bg} />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={`hsl(${hue} 80% 66%)`} />
      ))}
    </svg>
  );
}

function ItemLink({ provider, id, label }: { provider: string; id: string; label?: string }) {
  if (PROVIDERS.has(provider) || provider === 'spigot')
    return (
      <Link to="/market/$provider/$id" params={{ provider, id }}>
        {label || id}
      </Link>
    );
  return <span>{label || `${provider}/${id}`}</span>;
}

interface AskState {
  title: string;
  description?: string;
  picks: string[];
  action: string;
  danger?: boolean;
  run: (reason: string) => Promise<void>;
}

export function AdminModeration() {
  const canEdit = canAdmin('settings.update');
  const search = useSearch({ strict: false }) as { tab?: string };
  const initialTab: Tab =
    search.tab === 'flags' || search.tab === 'reports' || search.tab === 'blocked' || search.tab === 'audit'
      ? search.tab
      : 'submissions';

  const qc = useQueryClient();
  const q = useMarketQueueData();
  const mod = useQuery({
    queryKey: modKey,
    queryFn: getModeration,
    retry: false,
    staleTime: 60_000,
  });
  const flagsQ = useQuery({
    queryKey: flagsKey,
    queryFn: () => h0json<{ items: FlagRow[] }>('GET', FLAGS_URL).then((d) => d.items ?? []),
    retry: false,
    staleTime: 60_000,
  });
  const auditQ = useQuery({
    queryKey: auditKey,
    queryFn: () => getAudit(),
    retry: false,
    staleTime: 60_000,
  });

  const [tab, setTab] = useState<Tab>(initialTab);
  const [find, setFind] = useState('');
  const [flagLevel, setFlagLevel] = useState<'all' | FlagLevel>('all');
  const [flagDlg, setFlagDlg] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [ask, setAsk] = useState<AskState | null>(null);
  const [resolve, setResolve] = useState<MarketReport | null>(null);

  useEffect(() => {
    if (
      search.tab === 'flags' ||
      search.tab === 'reports' ||
      search.tab === 'blocked' ||
      search.tab === 'audit' ||
      search.tab === 'submissions'
    ) {
      setTab(search.tab);
    }
  }, [search.tab]);

  const items = q.data?.presets ?? [];
  const reports = q.data?.reports ?? [];
  const flagsList = flagsQ.data ?? [];
  const blocked = mod.data?.blocked ?? [];
  const auditList = auditQ.data ?? [];

  const needle = find.trim().toLowerCase();
  const shownSubs = useMemo(
    () =>
      needle
        ? items.filter((i) =>
            `${i.preset.name} ${i.preset.publisher.name} ${i.preset.summary} ${i.manifest.software.id}`
              .toLowerCase()
              .includes(needle),
          )
        : items,
    [items, needle],
  );
  const shownReports = useMemo(
    () =>
      needle
        ? reports.filter((r) =>
            `${r.body} ${r.reason} ${r.target_ref} ${r.target_kind} ${r.reporter_name ?? ''}`
              .toLowerCase()
              .includes(needle),
          )
        : reports,
    [reports, needle],
  );
  const shownFlags = useMemo(
    () =>
      flagsList.filter((f) => {
        if (flagLevel !== 'all' && f.level !== flagLevel) return false;
        if (!needle) return true;
        return `${f.provider} ${f.project_id} ${f.version_id ?? ''} ${f.level} ${f.note}`
          .toLowerCase()
          .includes(needle);
      }),
    [flagsList, flagLevel, needle],
  );
  const shownBlocked = useMemo(
    () =>
      needle
        ? blocked.filter((b) =>
            `${b.title} ${b.project_id} ${b.provider} ${b.reason} ${b.by ?? ''}`
              .toLowerCase()
              .includes(needle),
          )
        : blocked,
    [blocked, needle],
  );

  const invalidateAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: adminKey.queue }),
      qc.invalidateQueries({ queryKey: modKey }),
      qc.invalidateQueries({ queryKey: flagsKey }),
      qc.invalidateQueries({ queryKey: auditKey }),
    ]);
  };

  const saveFlags = async (next: FlagRow[], okMsg: string) => {
    try {
      await h0json('PUT', FLAGS_URL, { items: next });
      qc.setQueryData(flagsKey, next);
      toast({ title: okMsg, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: auditKey });
    } catch (e) {
      toast({ title: 'Could not save flags', description: errText(e), tone: 'error' });
    }
  };

  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn();
      toast({ title: okMsg, tone: 'ok' });
      await invalidateAll();
    } catch (e) {
      toast({ title: 'Action failed', description: errText(e), tone: 'error' });
    }
  };

  const now = Date.now();
  const waits = items.map((i) => now - new Date(i.submitted_at).getTime());
  const oldest = waits.length ? Math.max(...waits) : 0;
  const updates = items.filter(isUpdate).length;
  const malwareCount = reports.filter((r) => r.reason === 'malware').length;
  const maliciousFlags = flagsList.filter((f) => f.level === 'malicious').length;
  const heroTone = malwareCount || maliciousFlags ? 'bad' : items.length || reports.length ? 'warn' : 'ok';

  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>Marketplace</span>
        <Icon name="chevr" size={14} />
        <span>Moderation</span>
      </nav>

      <div className="amx">
        {/* Homepage-inspired status banner + All Servers header controls */}
        <section className={`amx-hero tone-${heroTone}`}>
          <div className="amx-hero-l">
            <span className="amx-eyebrow">Marketplace trust &amp; safety</span>
            <h2>Marketplace moderation</h2>
            <div className="sub">
              <span>
                <Icon name="layers" size={13} />
                {items.length} waiting
              </span>
              <span>
                <Icon name="shield" size={13} />
                {reports.length} open reports
              </span>
              <span>
                <Icon name="bolt" size={13} />
                {flagsList.length} active {flagsList.length === 1 ? 'flag' : 'flags'}
              </span>
              {items.length ? <span>Oldest {hours(oldest)}</span> : null}
            </div>
          </div>
          <div className="acts">
            {canEdit ? (
              <Button variant="outline" icon="shield" onClick={() => setFlagDlg(true)}>
                Flag a project
              </Button>
            ) : null}
            <Link className="btn out" to="/market">
              <Icon name="out" size={14} />
              Open Marketplace
            </Link>
            <Button variant="primary" icon="play" disabled={!shownSubs.length} onClick={() => setOpen(0)}>
              Start reviewing
            </Button>
          </div>
        </section>

        {q.isLoading && flagsQ.isLoading ? (
          <Skeleton w="100%" h={280} />
        ) : q.data === null && flagsQ.isError ? (
          <EmptyState icon="store" title="Moderation isn’t available">
            It needs the H0rizon extension and the Settings permission.
          </EmptyState>
        ) : (
          <>
            <div className="amx-kpis amx-kpis-5" role="group" aria-label="Moderation overview">
              <button
                type="button"
                className={`amx-kpi tone-warn${items.length ? ' has-items' : ''}`}
                aria-pressed={tab === 'submissions'}
                onClick={() => setTab('submissions')}
              >
                <div className="amx-kpi-top">
                  <span className="amx-kpi-lbl">Submissions</span>
                  <span className="amx-kpi-ico">
                    <Icon name="layers" size={14} />
                  </span>
                </div>
                <b className="amx-kpi-val">{items.length}</b>
                <span className="amx-kpi-sub">
                  {updates} {updates === 1 ? 'update' : 'updates'}, {items.length - updates} new
                </span>
              </button>

              <button
                type="button"
                className={`amx-kpi tone-bad${reports.length ? ' has-items' : ''}`}
                aria-pressed={tab === 'reports'}
                onClick={() => setTab('reports')}
              >
                <div className="amx-kpi-top">
                  <span className="amx-kpi-lbl">Open reports</span>
                  <span className="amx-kpi-ico">
                    <Icon name="shield" size={14} />
                  </span>
                </div>
                <b className="amx-kpi-val">{reports.length}</b>
                <span className="amx-kpi-sub">
                  {malwareCount ? `${malwareCount} about malware` : 'Add-ons, presets & creators'}
                </span>
              </button>

              <button
                type="button"
                className={`amx-kpi tone-bad${maliciousFlags ? ' has-items' : ''}`}
                aria-pressed={tab === 'flags'}
                onClick={() => setTab('flags')}
              >
                <div className="amx-kpi-top">
                  <span className="amx-kpi-lbl">Security flags</span>
                  <span className="amx-kpi-ico">
                    <Icon name="bolt" size={14} />
                  </span>
                </div>
                <b className="amx-kpi-val">{flagsList.length}</b>
                <span className="amx-kpi-sub">
                  {maliciousFlags ? `${maliciousFlags} blocking installs` : 'Enforced at install time'}
                </span>
              </button>

              <button
                type="button"
                className="amx-kpi"
                aria-pressed={tab === 'blocked'}
                onClick={() => setTab('blocked')}
              >
                <div className="amx-kpi-top">
                  <span className="amx-kpi-lbl">Blocked add-ons</span>
                  <span className="amx-kpi-ico">
                    <Icon name="lock" size={14} />
                  </span>
                </div>
                <b className="amx-kpi-val">{blocked.length}</b>
                <span className="amx-kpi-sub">Hidden from installs</span>
              </button>

              <button
                type="button"
                className="amx-kpi"
                aria-pressed={tab === 'audit'}
                onClick={() => setTab('audit')}
              >
                <div className="amx-kpi-top">
                  <span className="amx-kpi-lbl">Audit log</span>
                  <span className="amx-kpi-ico">
                    <Icon name="clock" size={14} />
                  </span>
                </div>
                <b className="amx-kpi-val">{auditList.length}</b>
                <span className="amx-kpi-sub">Recent moderation actions</span>
              </button>
            </div>

            <div className="amx-bar">
              <div className="amx-tabs" role="tablist" aria-label="Moderation sections">
                {(
                  [
                    ['submissions', 'Submissions', items.length, items.length ? 'warm' : ''],
                    ['reports', 'Reports', reports.length, reports.length ? 'hot' : ''],
                    ['flags', 'Flags', flagsList.length, maliciousFlags ? 'hot' : ''],
                    ['blocked', 'Blocked', blocked.length, ''],
                    ['audit', 'Audit log', undefined, ''],
                  ] as const
                ).map(([id, label, count, tone]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`amx-tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls={`amx-panel-${id}`}
                    className="amx-tab"
                    onClick={() => setTab(id)}
                  >
                    {label}
                    {count !== undefined ? (
                      <span className={`amx-tab-cnt${tone ? ` ${tone}` : ''}`}>{count}</span>
                    ) : null}
                  </button>
                ))}
              </div>

              {tab !== 'audit' ? (
                <div className="amx-search">
                  <Icon name="search" size={14} />
                  <input
                    placeholder={
                      tab === 'submissions'
                        ? 'Find a submission, software, or publisher'
                        : tab === 'reports'
                          ? 'Filter open reports'
                          : tab === 'flags'
                            ? 'Filter flagged projects or notes'
                            : 'Find a blocked add-on'
                    }
                    aria-label="Filter list"
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                  />
                </div>
              ) : null}
            </div>

            <div role="tabpanel" id={`amx-panel-${tab}`} aria-labelledby={`amx-tab-${tab}`}>
              {tab === 'submissions' ? (
                shownSubs.length ? (
                  <div className="amx-tbl-wrap">
                    <table className="amx-tbl">
                      <thead>
                        <tr>
                          <th>Submission</th>
                          <th>Runtime</th>
                          <th>Security scan</th>
                          <th>Submitted</th>
                          <th className="r">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownSubs.map((s, i) => (
                          <SubmissionRow
                            key={s.version_id ?? `${s.preset.id}:${s.version}`}
                            item={s}
                            reports={reportsFor(s, reports)}
                            blocked={blocked}
                            active={open === i}
                            act={act}
                            setAsk={setAsk}
                            onReview={() => setOpen(i)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="acard">
                    <EmptyState icon="check" title="No submissions waiting">
                      New presets and bundles show up here when a creator submits them for review.
                    </EmptyState>
                  </div>
                )
              ) : tab === 'reports' ? (
                shownReports.length ? (
                  <div className="amx-list">
                    {shownReports.map((r) => (
                      <ReportCard
                        key={r.id}
                        r={r}
                        act={act}
                        setAsk={setAsk}
                        onResolve={() => setResolve(r)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="acard">
                    <EmptyState icon="check" title="No open reports">
                      Reports about add-ons, presets, and creators show up here.
                    </EmptyState>
                  </div>
                )
              ) : tab === 'flags' ? (
                <FlagsPanel
                  flags={shownFlags}
                  allFlags={flagsList}
                  levelFilter={flagLevel}
                  onLevelFilter={setFlagLevel}
                  canEdit={canEdit}
                  loading={flagsQ.isPending}
                  onAdd={() => setFlagDlg(true)}
                  onRemove={(target) =>
                    void saveFlags(
                      flagsList.filter(
                        (x) =>
                          !(
                            x.provider === target.provider &&
                            x.project_id === target.project_id &&
                            (x.version_id ?? null) === (target.version_id ?? null)
                          ),
                      ),
                      `Removed flag on ${target.project_id}`,
                    )
                  }
                />
              ) : tab === 'blocked' ? (
                mod.isPending ? (
                  <Skeleton w="100%" h={160} />
                ) : shownBlocked.length ? (
                  <div className="amx-list">
                    {shownBlocked.map((b) => (
                      <BlockedRow key={`${b.provider}/${b.project_id}`} b={b} act={act} />
                    ))}
                  </div>
                ) : (
                  <div className="acard">
                    <EmptyState icon="shield" title="Nothing is blocked">
                      Blocked add-ons cannot be installed on any server until an admin unblocks them.
                    </EmptyState>
                  </div>
                )
              ) : (
                <AuditPanel q={auditQ} />
              )}
            </div>
          </>
        )}
      </div>

      {/* All Servers–style right-hand slide-over Focus Drawer for Submissions */}
      <Drawer open={open !== null && !!shownSubs[open]} onOpenChange={(o) => !o && setOpen(null)}>
        <DrawerContent
          className="amx-drawer"
          aria-label={
            open !== null && shownSubs[open]
              ? `${shownSubs[open].preset.name} ${shownSubs[open].version}`
              : 'Review submission'
          }
        >
          {open !== null && shownSubs[open] ? (
            <Review
              items={shownSubs}
              index={open}
              reports={reports}
              onIndex={setOpen}
              onClose={() => setOpen(null)}
              inDrawer
            />
          ) : null}
        </DrawerContent>
      </Drawer>

      <AddFlagDialog
        open={flagDlg}
        onClose={() => setFlagDlg(false)}
        onSave={async (row) => {
          const next = [
            ...flagsList.filter(
              (x) =>
                !(
                  x.provider === row.provider &&
                  x.project_id === row.project_id &&
                  (x.version_id ?? null) === (row.version_id ?? null)
                ),
            ),
            row,
          ];
          await saveFlags(next, `Flagged ${row.project_id}`);
          setFlagDlg(false);
        }}
      />
      <AskDialog ask={ask} onClose={() => setAsk(null)} />
      <ResolveDialog report={resolve} onClose={() => setResolve(null)} />
    </div>
  );
}

/* ── All Servers–style Submission Table Row with automated security scan ── */

function SubmissionRow({
  item,
  reports,
  blocked,
  active,
  act,
  setAsk,
  onReview,
}: {
  item: QueueItem;
  reports: MarketReport[];
  blocked: BlockedItem[];
  active: boolean;
  act: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setAsk: (a: AskState) => void;
  onReview: () => void;
}) {
  const p = item.preset;
  const comps = item.manifest?.components ?? [];
  const swLogo = softwareLogo(item.manifest.software.id);
  const flags = useQuery({
    queryKey: ['admin', 'market', 'scan', item.preset.id, item.version],
    queryFn: () =>
      checkFlags(
        comps
          .filter((c) => PROVIDERS.has(c.provider))
          .map((c) => ({ provider: c.provider as ProviderId, project_id: c.project })),
      ),
    enabled: comps.length > 0,
    staleTime: 120_000,
    retry: false,
  });
  const bad = new Set([
    ...(flags.data ?? []).filter((f) => f.level === 'malicious').map((f) => `${f.provider}:${f.project_id}`),
    ...blocked.map((b) => `${b.provider}:${b.project_id}`),
  ]);
  const hits = comps.filter((c) => bad.has(`${c.provider}:${c.project}`));
  const scanLabel = flags.isPending
    ? 'Scanning…'
    : hits.length
      ? `Flagged: ${hits.map((c) => c.title || c.project).join(', ')}`
      : 'Clean scan';

  return (
    <tr className={`amx-tr${active ? ' on' : ''}${hits.length || reports.length ? ' flagged' : ''}`}>
      <td>
        <div className="amx-tr-main">
          <Tile p={p} />
          <div className="amx-tr-txt">
            <div className="amx-card-h">
              <button type="button" className="amx-tr-name" onClick={onReview}>
                {p.name}
              </button>
              <span className="amx-pill acc mc">
                {isUpdate(item) ? `${p.version} → ${item.version}` : item.version}
              </span>
              <span className="amx-pill">{KIND[p.kind]}</span>
            </div>
            <div className="amx-meta">
              <span>
                by <b>{p.publisher.name}</b>
                {p.publisher.verified ? ' (Verified)' : ''}
              </span>
              {p.summary ? <span className="dot-sep amx-tr-sum">{p.summary}</span> : null}
            </div>
          </div>
        </div>
      </td>
      <td>
        <div className="amx-swbadge">
          {swLogo ? <img src={swLogo} alt="" width={16} height={16} /> : null}
          <span className="mc">
            {softwareName(item.manifest.software.id)} {item.manifest.software.version}
          </span>
        </div>
        <div className="amx-tr-sub">
          {comps.length} {comps.length === 1 ? 'add-on' : 'add-ons'}
          {item.manifest.world ? ' + world' : ''}
        </div>
      </td>
      <td>
        <div className="amx-chips">
          <span className={`amx-pill ${hits.length ? 'bad' : flags.isPending ? '' : 'ok'}`}>
            <Icon name={hits.length ? 'help' : 'shield'} size={12} />
            {scanLabel}
          </span>
          {reports.length ? (
            <span className="amx-pill bad">
              {reports.length} {reports.length === 1 ? 'report' : 'reports'}
            </span>
          ) : null}
        </div>
      </td>
      <td>
        <div className="amx-tr-time">{ago(item.submitted_at)}</div>
        <div className="amx-tr-sub">{isUpdate(item) ? 'Update' : 'New'}</div>
      </td>
      <td className="r">
        <div className="amx-acts r">
          <Button variant="primary" size="sm" onClick={onReview}>
            Full review
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon="check"
            onClick={() => void act(() => moderatePreset(p.id, 'approve'), `${p.name} published`)}
          >
            Approve
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() =>
              setAsk({
                title: `Reject ${p.name}`,
                description: 'Sent back to the publisher with your reason.',
                picks: QUICK,
                action: 'Reject',
                danger: true,
                run: (reason) => act(() => moderatePreset(p.id, 'reject', reason), `${p.name} rejected`),
              })
            }
          >
            Reject
          </Button>
        </div>
      </td>
    </tr>
  );
}

/* ── Merged Security Flags Panel (actively enforced in install engine) ── */

function FlagsPanel({
  flags,
  allFlags,
  levelFilter,
  onLevelFilter,
  canEdit,
  loading,
  onAdd,
  onRemove,
}: {
  flags: FlagRow[];
  allFlags: FlagRow[];
  levelFilter: 'all' | FlagLevel;
  onLevelFilter: (l: 'all' | FlagLevel) => void;
  canEdit: boolean;
  loading: boolean;
  onAdd: () => void;
  onRemove: (f: FlagRow) => void;
}) {
  const counts = {
    all: allFlags.length,
    malicious: allFlags.filter((f) => f.level === 'malicious').length,
    vulnerable: allFlags.filter((f) => f.level === 'vulnerable').length,
    deprecated: allFlags.filter((f) => f.level === 'deprecated').length,
  };

  return (
    <div className="amx-flags-sec">
      <div className="amx-flag-bar">
        <div className="amx-flag-pills" role="group" aria-label="Filter by severity">
          {(
            [
              ['all', 'All'],
              ['malicious', 'Malicious'],
              ['vulnerable', 'Vulnerable'],
              ['deprecated', 'Deprecated'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="amx-pick"
              aria-pressed={levelFilter === id}
              onClick={() => onLevelFilter(id)}
            >
              {label} <span className="num">{counts[id]}</span>
            </button>
          ))}
        </div>
        <span className="amx-flag-note">
          <Icon name="shield" size={13} />
          Enforced live: <b>Malicious</b> blocks installs; <b>Vulnerable</b> &amp; <b>Deprecated</b> warn
          server owners.
        </span>
      </div>

      {loading ? (
        <Skeleton w="100%" h={180} />
      ) : flags.length === 0 ? (
        <div className="acard">
          <EmptyState
            icon="shield"
            title={allFlags.length ? 'No flags match this filter' : 'No security flags'}
          >
            {allFlags.length
              ? 'Clear the severity filter or search to view all flags.'
              : 'Flag a malicious, vulnerable, or deprecated project to protect installs panel-wide.'}
          </EmptyState>
          {canEdit && !allFlags.length ? (
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
              <Button variant="primary" size="sm" onClick={onAdd}>
                Flag a project
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="amx-tbl-wrap">
          <table className="amx-tbl">
            <thead>
              <tr>
                <th>Project</th>
                <th>Severity</th>
                <th>Scope</th>
                <th>Admin note</th>
                {canEdit ? <th className="r">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {flags.map((f) => {
                const logo = platformLogo(f.provider);
                const meta = FLAG_LEVELS.find((x) => x.value === f.level) ?? {
                  value: 'vulnerable' as FlagLevel,
                  label: 'Vulnerable',
                  tone: 'warn',
                  effect: '',
                };
                return (
                  <tr key={`${f.provider}:${f.project_id}:${f.version_id ?? ''}`} className="amx-tr">
                    <td>
                      <div className="amx-tr-main">
                        <span className="amx-flogo" aria-hidden="true">
                          {logo ? (
                            <img src={logo} alt="" width={18} height={18} />
                          ) : (
                            <Icon name="plug" size={14} />
                          )}
                        </span>
                        <div className="amx-tr-txt">
                          <Link
                            className="amx-tr-name"
                            to="/market/$provider/$id"
                            params={{ provider: f.provider, id: itemRouteId(f.provider, f.project_id) }}
                          >
                            {f.project_id}
                          </Link>
                          <div className="amx-tr-sub">{cap(f.provider)}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`amx-pill ${meta.tone}`}>{meta.label}</span>
                    </td>
                    <td>
                      <span className="amx-pill mc">{f.version_id || 'All versions'}</span>
                    </td>
                    <td className="amx-fnote">{f.note}</td>
                    {canEdit ? (
                      <td className="r">
                        <Button size="sm" variant="ghost" onClick={() => onRemove(f)}>
                          Remove
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AddFlagDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (row: FlagRow) => Promise<void>;
}) {
  const [provider, setProvider] = useState('modrinth');
  const [projectId, setProjectId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [level, setLevel] = useState<FlagLevel>('vulnerable');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const meta = FLAG_LEVELS.find((x) => x.value === level) ?? {
    value: 'vulnerable' as FlagLevel,
    label: 'Vulnerable',
    tone: 'warn',
    effect: '',
  };

  const submit = async () => {
    if (!projectId.trim() || !note.trim()) return;
    setBusy(true);
    try {
      await onSave({
        provider,
        project_id: projectId.trim(),
        version_id: versionId.trim() || null,
        level,
        note: note.trim(),
      });
      setProjectId('');
      setVersionId('');
      setNote('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      icon="shield"
      title="Flag a project"
      description="Security flags are checked automatically on every install plan and preset submission."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={level === 'malicious' ? 'danger' : 'primary'}
            busy={busy}
            disabled={!projectId.trim() || !note.trim()}
            onClick={() => void submit()}
          >
            Flag
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <Field label="Provider">
            {() => (
              <Select label="Provider" value={provider} onChange={setProvider} options={FLAG_PROVIDERS} />
            )}
          </Field>
          <Field label="Severity">
            {() => (
              <Select
                label="Severity"
                value={level}
                onChange={(v) => setLevel(v as FlagLevel)}
                options={FLAG_LEVELS.map((l) => ({ value: l.value, label: l.label }))}
              />
            )}
          </Field>
        </div>
        <Field label="Project id or slug">
          {({ id }) => (
            <Input
              id={id}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="e.g. luckperms or 238222"
            />
          )}
        </Field>
        <Field label="Version id (optional)" hint="Leave empty to flag all versions of this project.">
          {({ id }) => (
            <Input
              id={id}
              value={versionId}
              onChange={(e) => setVersionId(e.target.value)}
              placeholder="Specific version id"
            />
          )}
        </Field>
        <Field label="Note" hint={meta.effect}>
          {({ id }) => (
            <Input
              id={id}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Explain why this project is flagged…"
            />
          )}
        </Field>
      </div>
    </RichDialog>
  );
}

/* ── Report card with direct actions ── */

function ReportCard({
  r,
  act,
  setAsk,
  onResolve,
}: {
  r: MarketReport;
  act: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
  setAsk: (a: AskState) => void;
  onResolve: () => void;
}) {
  const isMalware = r.reason === 'malware';
  const kindLabel =
    r.target_kind === 'listing'
      ? 'Add-on'
      : r.target_kind === 'preset'
        ? 'Preset'
        : r.target_kind === 'publisher'
          ? 'Creator'
          : cap(r.target_kind);
  const [prov, pid] = r.target_kind === 'listing' ? r.target_ref.split('/', 2) : ['', ''];

  return (
    <article className={`amx-card${isMalware ? ' flagged' : ''}`}>
      <div className="amx-card-top">
        <div className="amx-card-id">
          <span className={`amx-tile ${isMalware ? 'tone-bad' : 'tone-warn'}`}>
            <Icon name="shield" size={18} />
          </span>
          <div className="amx-card-title">
            <div className="amx-card-h">
              {r.target_kind === 'listing' && prov && pid ? (
                <ItemLink provider={prov} id={pid} label={r.target_ref} />
              ) : r.target_kind === 'publisher' ? (
                <Link to="/market/creators/$provider/$id" params={{ provider: 'h0rizon', id: r.target_ref }}>
                  {r.target_ref}
                </Link>
              ) : (
                <b>{r.target_ref}</b>
              )}
              <span className={`amx-pill ${isMalware ? 'bad' : 'warn'}`}>{REASON[r.reason] ?? r.reason}</span>
              <span className="amx-pill">{kindLabel}</span>
            </div>
            <div className="amx-meta">
              <span>Reported by {r.reporter_name || 'Deleted account'}</span>
              <span className="dot-sep">{ago(r.created_at)}</span>
            </div>
          </div>
        </div>
      </div>

      {r.body ? <p className="amx-body">{r.body}</p> : null}

      <div className="amx-card-ft">
        <div className="amx-acts">
          {r.target_kind === 'listing' && prov && pid ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() =>
                setAsk({
                  title: `Block ${r.target_ref}`,
                  description: 'No one on this panel will be able to install it until unblocked.',
                  picks: ['Malware or security risk', 'Breaks servers', 'Re-upload of someone else’s work'],
                  action: 'Block add-on',
                  danger: true,
                  run: async (reason) => {
                    await act(async () => {
                      await blockListing({ provider: prov, project_id: pid, title: pid, reason });
                      await resolveReport(r.id, `Blocked add-on: ${reason}`);
                    }, 'Add-on blocked and report closed');
                  },
                })
              }
            >
              Block add-on
            </Button>
          ) : null}

          {r.target_kind === 'preset' ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() =>
                setAsk({
                  title: 'Remove preset',
                  description: 'Takes the preset off the marketplace and resolves this report.',
                  picks: ['Malware or harmful', 'Broken', 'Not original', 'Breaks panel rules'],
                  action: 'Remove preset',
                  danger: true,
                  run: async (reason) => {
                    await act(async () => {
                      await moderatePreset(r.target_ref, 'remove', reason);
                      await resolveReport(r.id, `Removed preset: ${reason}`);
                    }, 'Preset removed and report closed');
                  },
                })
              }
            >
              Remove preset
            </Button>
          ) : null}

          {r.target_kind === 'publisher' ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() =>
                setAsk({
                  title: 'Suspend creator',
                  description: 'Hides their published presets and resolves this report.',
                  picks: ['Impersonation', 'Spam', 'Stolen projects', 'Abusive'],
                  action: 'Suspend creator',
                  danger: true,
                  run: async (reason) => {
                    await act(async () => {
                      await moderatePublisher(r.target_ref, 'suspend', reason);
                      await resolveReport(r.id, `Suspended creator: ${reason}`);
                    }, 'Creator suspended and report closed');
                  },
                })
              }
            >
              Suspend creator
            </Button>
          ) : null}

          <Button variant="outline" size="sm" aria-label={`Resolve report ${r.id}`} onClick={onResolve}>
            Resolve
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void act(() => resolveReport(r.id, 'Dismissed'), 'Report dismissed')}
          >
            Dismiss
          </Button>
        </div>
      </div>
    </article>
  );
}

/* ── Blocked add-on row ── */

function BlockedRow({
  b,
  act,
}: {
  b: BlockedItem;
  act: (fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const detail = useQuery({
    queryKey: ['market', 'detail', b.provider, b.project_id],
    queryFn: () => getDetail(b.provider as ProviderId, b.project_id),
    enabled: PROVIDERS.has(b.provider),
    staleTime: 600_000,
    retry: false,
  });
  const icon = httpsOnly(detail.data?.icon_url);
  const author = detail.data?.authors[0]?.name ?? '';
  const name = b.title || detail.data?.title || b.project_id;
  return (
    <div className="amx-brow">
      {icon ? (
        <img
          src={icon}
          alt=""
          width={40}
          height={40}
          style={{ borderRadius: 10, flex: 'none' }}
          loading="lazy"
        />
      ) : (
        <Px name={name} size={40} r={10} />
      )}
      <div className="amx-brow-info">
        <ItemLink provider={b.provider} id={b.project_id} label={name} />
        <small>
          {author ? `${author} · ` : ''}
          {b.reason} · blocked by {b.by || 'an admin'}, {ago(b.created_at)}
        </small>
      </div>
      <span className="amx-pill bad">Can’t be installed</span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void act(() => unblockListing(b.provider, b.project_id), `${name} unblocked`)}
      >
        Unblock
      </Button>
    </div>
  );
}

/* ── Audit log ── */

const PRESET_ACTION: Record<string, string> = {
  approve: 'Approved',
  reject: 'Rejected',
  remove: 'Removed',
  official: 'Marked as official',
  unofficial: 'Removed official mark from',
  'verify-build': 'Verified the build of',
};
const PUBLISHER_ACTION: Record<string, string> = {
  verify_publisher: 'Verified a creator',
  unverify_publisher: 'Removed a creator’s verified badge',
  suspend_publisher: 'Suspended a creator',
  unsuspend_publisher: 'Lifted creator suspension',
};

function auditMessage(e: AuditEntry): ReactNode {
  const d = e.detail as Record<string, string | number | string[] | null | undefined>;
  const reason = d.reason ? ` (${d.reason})` : '';
  const on =
    typeof d.provider === 'string' && typeof d.project_id === 'string' ? (
      <ItemLink provider={d.provider} id={d.project_id} />
    ) : (
      'an item'
    );
  switch (e.action) {
    case 'resolve_report':
      return <>Resolved a report: {String(d.resolution ?? '')}</>;
    case 'block':
      return (
        <>
          Blocked {String(d.title ?? '')}
          {reason}
        </>
      );
    case 'unblock':
      return <>Unblocked {String(d.title ?? '')}</>;
    case 'publish': {
      const custom = Array.isArray(d.custom) ? d.custom : [];
      return (
        <>Published Discover{custom.length ? `: sections ${custom.map((c) => `“${c}”`).join(', ')}` : ''}</>
      );
    }
    case 'hide_review':
    case 'publish_review':
      return (
        <>
          Updated legacy item on {on}
          {reason}
        </>
      );
  }
  if (PRESET_ACTION[e.action])
    return (
      <>
        {PRESET_ACTION[e.action]} preset {String(d.slug ?? '')}
        {reason}
      </>
    );
  return (
    <>
      {PUBLISHER_ACTION[e.action] ?? e.action.replaceAll('_', ' ')}
      {reason}
    </>
  );
}

function AuditPanel({ q }: { q: ReturnType<typeof useQuery<AuditEntry[] | null>> }) {
  if (q.isPending) return <Skeleton w="100%" h={180} />;
  if (q.isError || !q.data)
    return (
      <div className="acard">
        <EmptyState icon="clock" title="Audit log couldn’t be loaded">
          {q.isError ? errText(q.error) : 'It comes with the marketplace update.'}
        </EmptyState>
      </div>
    );
  if (!q.data.length)
    return (
      <div className="acard">
        <EmptyState icon="clock" title="No actions recorded yet">
          Every moderation decision and Discover layout publish is logged here.
        </EmptyState>
      </div>
    );
  return (
    <ol className="amx-audit">
      {q.data.map((e) => {
        const who = e.who || 'Admin';
        return (
          <li key={e.id}>
            <time dateTime={e.at}>{ago(e.at)}</time>
            <span className="who">
              <span className="av" aria-hidden="true">
                {who.slice(0, 2).toUpperCase()}
              </span>
              {who}
            </span>
            <span className="msg">{auditMessage(e)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/* ── Quick reason dialog (for Reject / Block / Remove / Suspend) ── */

function AskDialog({ ask, onClose }: { ask: AskState | null; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    setText('');
    onClose();
  };
  const submit = async () => {
    if (!ask || !text.trim()) return;
    setBusy(true);
    try {
      await ask.run(text.trim());
      close();
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!ask}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="shield"
      title={ask?.title ?? ''}
      description={ask?.description}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant={ask?.danger ? 'danger' : 'primary'}
            busy={busy}
            disabled={!text.trim()}
            onClick={() => void submit()}
          >
            {ask?.action ?? 'Confirm'}
          </Button>
        </>
      }
    >
      {ask?.picks.length ? (
        <div className="amx-picks">
          {ask.picks.map((p) => (
            <button
              key={p}
              type="button"
              className="amx-pick"
              aria-pressed={text === p}
              onClick={() => setText(p)}
            >
              {p}
            </button>
          ))}
        </div>
      ) : null}
      <Field label="Reason" hint="Recorded in the audit log.">
        {({ id }) => (
          <Input
            id={id}
            value={text}
            maxLength={500}
            placeholder="Write a brief reason…"
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}

/* ── Resolve report dialog ── */

function ResolveDialog({ report, onClose }: { report: MarketReport | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!report) return;
    setBusy(true);
    try {
      await marketAdmin('POST', `reports/${encodeURIComponent(report.id)}/resolve`, {
        resolution: text.trim(),
      });
      toast({ title: 'Report resolved', tone: 'ok' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminKey.queue }),
        qc.invalidateQueries({ queryKey: auditKey }),
      ]);
      setText('');
      onClose();
    } catch (e) {
      toast({ title: 'Couldn’t resolve the report', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!report}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      icon="check"
      title="Resolve report"
      description={
        report ? `${REASON[report.reason] ?? report.reason} · about a ${report.target_kind}` : undefined
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!text.trim()} onClick={() => void go()}>
            Resolve
          </Button>
        </>
      }
    >
      <Field label="What you did" hint="Kept with the report for other admins.">
        {({ id }) => (
          <textarea
            id={id}
            className="inp"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}

/* ── Full preset Review modal (manifest diff, publisher actions, J / K / A shortcuts) ── */

interface Publisher {
  publisher: { uuid: string; name: string; verified: boolean; joined?: string; suspended?: boolean };
  presets: unknown[];
}
interface Detail {
  preset: { manifest?: Manifest; current_version?: string; status?: string; gallery?: { url: string }[] };
}

const compKey = (c: ManifestComponent) => `${c.provider}:${c.project}`;
function diff(from: Manifest | undefined, to: Manifest) {
  if (!from) return null;
  const old = new Map(from.components.map((c) => [compKey(c), c]));
  const now = new Map(to.components.map((c) => [compKey(c), c]));
  const out: { cls: 'add' | 'rm' | 'chg'; text: string }[] = [];
  const order = { add: 0, rm: 1, chg: 2 };
  if (from.software.version !== to.software.version || from.software.id !== to.software.id)
    out.push({ cls: 'chg', text: `${to.software.id} ${from.software.version} → ${to.software.version}` });
  for (const [k, c] of now) {
    const o = old.get(k);
    const name = c.title || c.project;
    if (!o) out.push({ cls: 'add', text: `${name} ${c.version}` });
    else if (o.version !== c.version) out.push({ cls: 'chg', text: `${name} ${o.version} → ${c.version}` });
  }
  for (const [k, c] of old) if (!now.has(k)) out.push({ cls: 'rm', text: c.title || c.project });
  const files = (to.files?.length ?? 0) - (from.files?.length ?? 0);
  if (files)
    out.push({ cls: 'chg', text: `${Math.abs(files)} ${files > 0 ? 'more' : 'fewer'} config files` });
  return out.sort((a, b) => order[a.cls] - order[b.cls]);
}

function Review({
  items,
  index,
  reports,
  onIndex,
  onClose,
  inDrawer,
}: {
  items: QueueItem[];
  index: number;
  reports: MarketReport[];
  onIndex: (i: number) => void;
  onClose: () => void;
  inDrawer?: boolean;
}) {
  const qc = useQueryClient();
  const it = items[index] as QueueItem;
  const p = it.preset;
  const [decision, setDecision] = useState<Decision>('approve');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const rep = reportsFor(it, reports);
  const detail = useQuery({
    queryKey: ['admin', 'market', 'preset', p.slug],
    queryFn: () =>
      h0json<Detail>('GET', `/api/client/h0rizon/market/presets/${encodeURIComponent(p.slug)}`).catch(
        () => null,
      ),
    retry: false,
  });
  const pub = useQuery({
    queryKey: ['admin', 'market', 'publisher', p.publisher.uuid],
    queryFn: () =>
      h0json<Publisher>(
        'GET',
        `/api/client/h0rizon/market/publishers/${encodeURIComponent(p.publisher.uuid)}`,
      ).catch(() => null),
    retry: false,
  });
  const known = it.manifest.components.every((c) => c.provider !== 'url');
  const changes = isUpdate(it) ? diff(detail.data?.preset.manifest, it.manifest) : null;
  const shots = detail.data?.preset.gallery ?? [];
  const needsNote = decision !== 'approve';
  const next = () => onIndex(Math.min(index + 1, items.length - 1));
  const prev = () => onIndex(Math.max(index - 1, 0));
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on item change only
  useEffect(() => {
    setDecision('approve');
    setNote('');
  }, [it.preset.id, it.version]);

  const decide = async (d: Decision = decision) => {
    if (d !== 'approve' && !note.trim()) {
      toast({
        title: 'Add a note for the publisher',
        description: 'Hide and Reject need one.',
        tone: 'error',
      });
      return;
    }
    setBusy(true);
    try {
      const action = d === 'hide' ? 'remove' : d;
      await marketAdmin(
        'POST',
        `presets/${encodeURIComponent(p.id)}/${action}`,
        note.trim() ? { reason: note.trim() } : {},
      );
      toast({
        title: `${p.name} ${d === 'approve' ? 'approved' : d === 'hide' ? 'hidden' : 'rejected'}`,
        tone: 'ok',
      });
      const last = items.length === 1;
      await Promise.all([
        qc.invalidateQueries({ queryKey: adminKey.queue }),
        qc.invalidateQueries({ queryKey: auditKey }),
      ]);
      if (last) onClose();
      else if (index >= items.length - 1) onIndex(index - 1);
    } catch (e) {
      toast({ title: 'Couldn’t save the decision', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea, input') || e.metaKey || e.ctrlKey || e.altKey || busy) return;
      const k = e.key.toLowerCase();
      if (k === 'j' || e.key === 'ArrowDown') next();
      else if (k === 'k' || e.key === 'ArrowUp') prev();
      else if (k === 'a') void decide('approve');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const publisherAction = async (action: 'verify' | 'unverify' | 'suspend' | 'unsuspend') => {
    try {
      await marketAdmin('POST', `publishers/${encodeURIComponent(p.publisher.uuid)}/${action}`, {});
      toast({
        title: `Publisher ${action === 'verify' ? 'verified' : action === 'unverify' ? 'unverified' : `${action}ed`}`,
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'market', 'publisher', p.publisher.uuid] });
      await qc.invalidateQueries({ queryKey: adminKey.queue });
    } catch (e) {
      toast({ title: 'Couldn’t change the publisher', description: (e as Error).message, tone: 'error' });
    }
  };
  const pb = pub.data?.publisher;
  const label = decision === 'approve' ? 'Approve' : decision === 'hide' ? 'Hide' : 'Reject';

  const swLogo = softwareLogo(it.manifest.software.id);

  if (inDrawer) {
    return (
      <div className="amx-sheet">
        <header className="amx-sheet-h">
          <div className="amx-sheet-top">
            <div className="amx-sheet-id">
              <Tile p={p} />
              <div style={{ minWidth: 0 }}>
                <h3>
                  {p.name} <span className="mc">{it.version}</span>
                </h3>
                <p>
                  {KIND[p.kind]} by <b>{p.publisher.name}</b> · {ago(it.submitted_at)} ·{' '}
                  {isUpdate(it) ? 'update' : 'new'}
                </p>
              </div>
            </div>
            <div className="amx-sheet-nav">
              <span className="hint">
                {index + 1} / {items.length}
              </span>
              <button
                type="button"
                className="amx-icobtn"
                aria-label="Previous submission"
                disabled={index <= 0}
                onClick={prev}
              >
                <Icon name="up" size={14} />
              </button>
              <button
                type="button"
                className="amx-icobtn"
                aria-label="Next submission"
                disabled={index >= items.length - 1}
                onClick={next}
              >
                <Icon name="chev" size={14} />
              </button>
              <button type="button" className="amx-icobtn" aria-label="Close review" onClick={onClose}>
                <Icon name="x" size={14} />
              </button>
            </div>
          </div>
          <div className="amx-sheet-meta">
            <span className="amx-swbadge">
              {swLogo ? <img src={swLogo} alt="" width={15} height={15} /> : null}
              <span className="mc">
                {softwareName(it.manifest.software.id)} {it.manifest.software.version}
              </span>
            </span>
            <span className="amx-pill">
              {it.manifest.components.length} add-ons{it.manifest.world ? ' · world' : ''}
            </span>
            <span className="amx-pill">{compact.format(p.downloads)} installs</span>
          </div>
        </header>

        <div className="amx-sheet-body">
          <div className="mrv amx-mrv-stack">
            <div className="l">
              <div className="card mk2">
                <div className="sh2">
                  <Tile p={p} className="tile" />
                  <div className="grow">
                    <b>{p.name}</b>
                    <small>
                      by {p.publisher.name} · {KIND[p.kind]}
                    </small>
                  </div>
                  <span className="chip">
                    <span className="dot prog" />
                    Pending
                  </span>
                </div>
                <p>{p.summary}</p>
                <div className="mft">
                  <span className="meta">
                    <span>
                      <Icon name="download" size={13} />
                      {compact.format(p.downloads)}
                    </span>
                  </span>
                  <span className="grow" />
                  <span className="hint">Storefront preview</span>
                </div>
              </div>
              {it.changelog ? (
                <div className="amx-rev-card">
                  <h4>Changelog</h4>
                  <p className="amx-body">{it.changelog}</p>
                </div>
              ) : null}
              {changes ? (
                <div className="amx-rev-card">
                  <h4>What changed</h4>
                  {changes.length ? (
                    <ul className="mrv-diff">
                      {changes.map((c) => (
                        <li key={`${c.cls}:${c.text}`} className={c.cls}>
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="hint">No change to software, add-ons, or config count.</p>
                  )}
                </div>
              ) : null}
              <div className="amx-rev-card">
                <h4>Included add-ons ({it.manifest.components.length})</h4>
                <div className="amx-chips">
                  {it.manifest.components.map((c) => (
                    <span key={c.id} className="amx-pill">
                      <Icon name="plug" size={12} />
                      {c.title || c.project} <small className="mc">{c.version}</small>
                    </span>
                  ))}
                </div>
              </div>
              <div className="amx-rev-card">
                <h4>Automated checks</h4>
                <ul className="mrv-chk">
                  <li className="ok">
                    <Icon name="check" size={14} />
                    Submit-time secret scan passed
                  </li>
                  <li className={known ? 'ok' : 'wn'}>
                    <Icon name={known ? 'check' : 'help'} size={14} />
                    {known
                      ? 'Every add-on comes from a known marketplace source'
                      : 'Contains a direct URL add-on — inspect carefully'}
                  </li>
                  <li className={rep.length ? 'bd' : 'ok'}>
                    <Icon name={rep.length ? 'help' : 'check'} size={14} />
                    {rep.length ? `${rep.length} open report(s) on this preset` : 'No open reports'}
                  </li>
                </ul>
              </div>
              <div className="amx-rev-card">
                <div className="amx-rev-row">
                  <div>
                    <h4>Publisher</h4>
                    <div className="amx-meta">
                      <b>{pb?.name ?? p.publisher.name}</b>
                      {pb?.verified || p.publisher.verified ? (
                        <span className="amx-pill acc">Verified</span>
                      ) : null}
                      {pub.data ? <span className="dot-sep">{pub.data.presets.length} published</span> : null}
                    </div>
                  </div>
                  <div className="amx-acts">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void publisherAction(pb?.verified ? 'unverify' : 'verify')}
                    >
                      {pb?.verified ? 'Unverify' : 'Verify'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void publisherAction(pb?.suspended ? 'unsuspend' : 'suspend')}
                    >
                      {pb?.suspended ? 'Unsuspend' : 'Suspend'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="r">
              <div className="amx-rev-card">
                <h4>Decision</h4>
                <div className="mrv-dec" role="radiogroup" aria-label="Decision">
                  {DECISIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={decision === d.id}
                      className={`mrv-opt${decision === d.id ? ` on ${d.tone}` : ''}`}
                      onClick={() => setDecision(d.id)}
                    >
                      <Icon name={d.icon} size={14} />
                      <span>
                        <b>{d.title}</b>
                        <small>{d.sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="fl" style={{ marginTop: 12 }}>
                  <label htmlFor="mr">
                    Note to the publisher <i>(needed for hide or reject)</i>
                  </label>
                  <textarea
                    id="mr"
                    className="inp"
                    placeholder="The publisher sees this."
                    maxLength={1000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <div className="mrv-qr">
                    {QUICK.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setNote((n) => (n.trim() ? `${n.trim()} ${r}.` : `${r}.`))}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer className="amx-sheet-ft">
          <div className="amx-sheet-keys">
            <span>
              <kbd>J</kbd>/<kbd>K</kbd> step
            </span>
            <span>
              <kbd>A</kbd> approve
            </span>
          </div>
          <div className="amx-acts">
            <Button variant="outline" disabled={index >= items.length - 1} onClick={next}>
              Skip
            </Button>
            <Button
              variant="primary"
              busy={busy}
              disabled={needsNote && !note.trim()}
              onClick={() => void decide()}
            >
              {items.length > 1 ? `${label} and next` : label}
            </Button>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <RichDialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      title={`${p.name} ${it.version}`}
      description={`${KIND[p.kind]} by ${p.publisher.name} · submitted ${ago(it.submitted_at)} · ${isUpdate(it) ? 'an update' : 'new'}`}
      meta={
        <>
          <span>
            <Icon name="download" size={13} />
            {compact.format(p.downloads)} installs
          </span>
          <span>
            {cap(it.manifest.software.id)} {it.manifest.software.version}
          </span>
          <span>
            {it.manifest.components.length} add-ons{it.manifest.world ? ' · world' : ''}
          </span>
        </>
      }
      bodyClass="h0-p0"
      footerStart={
        <>
          <span className="hint">
            {index + 1} of {items.length}
          </span>
          <span className="keys">
            <kbd>J</kbd>Next
          </span>
          <span className="keys">
            <kbd>K</kbd>Previous
          </span>
          <span className="keys">
            <kbd>A</kbd>Approve
          </span>
        </>
      }
      footer={
        <>
          <Button variant="outline" disabled={index >= items.length - 1} onClick={next}>
            Skip
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={needsNote && !note.trim()}
            onClick={() => void decide()}
          >
            {items.length > 1 ? `${label} and next` : label}
          </Button>
        </>
      }
    >
      <div className="mrv">
        <div className="l">
          <div className="card mk2">
            <div className="sh2">
              <Tile p={p} className="tile" />
              <div className="grow">
                <b>{p.name}</b>
                <small>
                  by {p.publisher.name} · {KIND[p.kind]}
                </small>
              </div>
              <span className="chip">
                <span className="dot prog" />
                Pending
              </span>
            </div>
            <p>{p.summary}</p>
            <div className="mft">
              <span className="meta">
                <span>
                  <Icon name="download" size={13} />
                  {compact.format(p.downloads)}
                </span>
              </span>
              <span className="grow" />
              <span className="hint">How it will look</span>
            </div>
          </div>
          {shots.length ? (
            <div className="shots">
              {shots.slice(0, 3).map((s) => (
                <span key={s.url} style={{ backgroundImage: `url(${s.url})`, backgroundSize: 'cover' }} />
              ))}
            </div>
          ) : null}
          <span className="mrv-h">Automatic checks</span>
          <div className="mrv-ck">
            <div className="ok">
              <Icon name="check" size={14} label="Passed" />
              <span>Passed the submit checks</span>
              <small>Secret scan and preset rules</small>
            </div>
            <div className={known ? 'ok' : 'wn'}>
              <Icon name={known ? 'check' : 'help'} size={14} label={known ? 'Passed' : 'Look at it'} />
              <span>
                {known ? 'Every add-on comes from a known source' : 'Some add-ons come from a direct link'}
              </span>
              <small>
                {[...new Set(it.manifest.components.map((c) => c.provider))].join(', ') || 'No add-ons'}
              </small>
            </div>
            <div>
              <Icon name="help" size={14} label="Not checked" />
              <span>Test start not run</span>
              <small>Not available yet</small>
            </div>
          </div>
          {isUpdate(it) ? (
            <>
              <span className="mrv-h">What changed since {p.version}</span>
              <div className="mrv-df">
                {changes === null ? (
                  <span className="hint">
                    {detail.isLoading ? 'Comparing…' : 'The published version couldn’t be read.'}
                  </span>
                ) : changes.length ? (
                  changes.map((c) => (
                    <span key={`${c.cls}${c.text}`} className={`chip ${c.cls}`}>
                      <Icon
                        name={
                          c.cls === 'add'
                            ? 'plus'
                            : c.cls === 'rm'
                              ? 'minus'
                              : c.text.includes('config')
                                ? 'edit'
                                : 'refresh'
                        }
                        size={12}
                        label={c.cls === 'add' ? 'Added' : c.cls === 'rm' ? 'Removed' : 'Changed'}
                      />
                      {c.text}
                    </span>
                  ))
                ) : (
                  <span className="hint">No add-on or version changes; files or text only.</span>
                )}
              </div>
            </>
          ) : null}
          {it.changelog ? (
            <>
              <span className="mrv-h">Changelog</span>
              <p className="mute" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                {it.changelog}
              </p>
            </>
          ) : null}
        </div>
        <div className="r">
          <div className="mrv-pub">
            <div className="h">
              <span
                className="av"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--w3)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {p.publisher.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="grow">
                <b>{p.publisher.name}</b>
                <small>
                  {pb?.joined
                    ? `Joined ${new Date(pb.joined).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`
                    : 'Publisher'}
                  {(pb?.verified ?? p.publisher.verified) ? ' · verified' : ''}
                  {pb?.suspended ? ' · suspended' : ''}
                </small>
              </span>
              <Menu
                trigger={
                  <button type="button" className="ib" aria-label="Publisher actions">
                    <Icon name="dots" size={16} />
                  </button>
                }
                items={[
                  (pb?.verified ?? p.publisher.verified)
                    ? {
                        label: 'Remove verified badge',
                        icon: 'x',
                        onSelect: () => void publisherAction('unverify'),
                      }
                    : {
                        label: 'Verify publisher',
                        icon: 'check',
                        onSelect: () => void publisherAction('verify'),
                      },
                  { kind: 'separator' },
                  pb?.suspended
                    ? { label: 'Lift suspension', onSelect: () => void publisherAction('unsuspend') }
                    : {
                        label: 'Suspend publisher',
                        icon: 'lock',
                        danger: true,
                        onSelect: () => void publisherAction('suspend'),
                      },
                ]}
              />
            </div>
            <dl>
              <div>
                <dt>Published</dt>
                <dd>{pub.data ? pub.data.presets.length : '—'}</dd>
              </div>
              <div>
                <dt>Installs</dt>
                <dd>{compact.format(p.downloads)}</dd>
              </div>
              <div>
                <dt>Reports</dt>
                <dd>{rep.length}</dd>
              </div>
            </dl>
          </div>
          {rep.length ? (
            <div className="alert warn" style={{ margin: 0 }}>
              <Icon name="help" size={16} />
              <div className="at">
                {rep.length === 1 ? '1 report' : `${rep.length} reports`} on this preset
              </div>
              <div className="ad">
                {rep
                  .slice(0, 2)
                  .map((r) => `“${r.body || REASON[r.reason]}”`)
                  .join(' ')}
              </div>
            </div>
          ) : null}
          <span className="mrv-h">Decision</span>
          <div className="mrv-dc" role="radiogroup" aria-label="Decision">
            {DECISIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={decision === d.id}
                onClick={() => setDecision(d.id)}
              >
                <span className={`ti ${d.tone}`}>
                  <Icon name={d.icon} size={14} />
                </span>
                <span>
                  <b>{d.title}</b>
                  <small>{d.sub}</small>
                </span>
                <span className={decision === d.id ? 'rad on' : 'rad'} style={{ position: 'static' }} />
              </button>
            ))}
          </div>
          <div className="fl">
            <label htmlFor="mr">
              Note to the publisher <i>(needed for hide or reject)</i>
            </label>
            <textarea
              id="mr"
              className="inp"
              placeholder="The publisher sees this."
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="mrv-qr">
              {QUICK.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setNote((n) => (n.trim() ? `${n.trim()} ${r}.` : `${r}.`))}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </RichDialog>
  );
}

// Marketplace › Moderation (D-046 phase 3, tools/prototypes/market/fused.html "modPage"): one admin page for reports,
// held reviews, preset submissions, blocked add-ons, the audit log and the review rules. Reuses the v0.8/v0.9 routes
// (queue, hide review, resolve report, moderate preset or publisher) and the phase 3 ones (extension
// src/routes/moderation.rs). Admin › Marketplace › Queue keeps the full preset review with the manifest diff.
// Styles: moderation.css (the prototype's .mtile/.mcard/.mreason/.crow/.alog/.setrow, one-to-one).

import { platformLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import { checkFlags, getDetail, httpsOnly } from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import {
  type AuditEntry,
  type BlockedItem,
  banReviewer,
  blockListing,
  DEFAULT_MOD_RULES,
  getAudit,
  getModeration,
  type HeldReview,
  hideReview,
  type ModRules,
  moderatePreset,
  moderatePublisher,
  PresetError,
  publishReview,
  putModRules,
  resolveReport,
  unbanReviewer,
  unblockListing,
} from '@h0/core/marketPresets';
import { ago } from '@h0/core/time';
import {
  Button,
  EmptyState,
  Field,
  Icon,
  type IconName,
  Input,
  RichDialog,
  Skeleton,
  Switch,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useAccount } from '@/api/queries';
import { adminKey, type MarketReport, type QueueItem, queueQuery } from '@/features/admin/api';
import { modKey } from './modCount';
import './moderation.css';

const auditKey = ['admin', 'market', 'audit'] as const;

type Tab = 'reports' | 'held' | 'subs' | 'blocked' | 'audit' | 'rules';

const REASON: Record<string, string> = {
  malware: 'Malware',
  broken: 'Broken',
  spam: 'Spam',
  inappropriate: 'Not OK here',
  copyright: 'Someone else’s work',
  other: 'Other',
};
const PROVIDERS = new Set(['modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher']);
const errText = (e: unknown) => (e instanceof PresetError || e instanceof Error ? e.message : String(e));

/** The prototype's icons the design system's set doesn't have (fused.html `P`, 24px grid, 2px stroke). */
const PATHS = {
  flag: <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" />,
  inbox: (
    <>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m4.9 4.9 14.2 14.2" />
    </>
  ),
  message: (
    <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z" />
  ),
  warn: (
    <>
      <path d="M12 3 2 21h20z" />
      <path d="M12 10v4M12 18h.01" />
    </>
  ),
  star: <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" />,
};
type ModIconName = keyof typeof PATHS;
const isModIcon = (n: string): n is ModIconName => n in PATHS;

function Ic({
  name,
  size = 16,
  fill,
}: {
  name: ModIconName | IconName;
  size?: 12 | 14 | 16;
  fill?: boolean;
}) {
  if (!isModIcon(name)) return <Icon name={name} size={size} />;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The prototype's `stars()`: five 12px stars, amber up to the rating. */
function Stars({ value }: { value: number }) {
  const on = Math.round(value);
  return (
    <span className="mf-mstars" role="img" aria-label={`${value} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className={i < on ? 'on' : undefined}>
          <Ic name="star" size={12} fill={i < on} />
        </span>
      ))}
    </span>
  );
}

/** The prototype's `px()`: a mirrored 6×6 pixel face from the name, in the item's hue (the stand-in icon). */
function Px({ name, size, r }: { name: string; size: number; r: number }) {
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
      className="mf-px"
      width={size}
      height={size}
      viewBox="-1 -1 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ borderRadius: r, background: bg }}
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={`hsl(${hue} 80% 66%)`} />
      ))}
    </svg>
  );
}

/** "provider/project" from a listing report; null for anything else. */
function listingRef(ref: string): { provider: ProviderId; id: string } | null {
  const [p, ...rest] = ref.split('/');
  const id = rest.join('/');
  return p && id && PROVIDERS.has(p) ? { provider: p as ProviderId, id } : null;
}

/** An item's name, first author and icon (the detail query the item page uses, so it's shared). */
function useDetail(provider: string, id: string | null | undefined) {
  const ok = !!id && PROVIDERS.has(provider);
  const d = useQuery({
    queryKey: ['market', 'detail', provider, id],
    queryFn: ({ signal }) => getDetail(provider as ProviderId, id ?? '', signal),
    enabled: ok,
    retry: false,
    staleTime: 600_000,
  }).data;
  return { title: d?.title ?? id ?? '', author: d?.authors?.[0]?.name ?? null, icon: httpsOnly(d?.icon_url) };
}

function ItemLink({ provider, id, label }: { provider: string; id: string; label?: string }) {
  const d = useDetail(provider, id);
  // the name we stored (a blocked add-on's title) beats the bare id while the source answers
  const title = label && d.title === id ? label : d.title;
  // presets have no item page (they open New instance); show the slug
  if (provider === 'local') return <span className="mono">{id}</span>;
  return (
    <Link className="mf-mlink" to="/market/$provider/$id" params={{ provider, id }}>
      {title}
    </Link>
  );
}

/** Pick a reason (quick picks or your own words), then act. */
type Ask = {
  title: string;
  picks: string[];
  action: string;
  danger?: boolean;
  run: (reason: string) => Promise<unknown>;
};
function ReasonDialog({ ask, onClose }: { ask: Ask | null; onClose: () => void }) {
  const [pick, setPick] = useState('');
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reason = (pick === 'own' ? own : pick).trim();
  const close = () => {
    setPick('');
    setOwn('');
    setError('');
    onClose();
  };
  const go = async () => {
    if (!ask || !reason) return;
    setBusy(true);
    setError('');
    try {
      await ask.run(reason);
      close();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!ask}
      onOpenChange={(o) => !o && close()}
      title={ask?.title ?? ''}
      description="The reason goes in the audit log."
      icon="shield"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button variant={ask?.danger ? 'danger' : 'primary'} busy={busy} disabled={!reason} onClick={go}>
            {ask?.action}
          </Button>
        </>
      }
    >
      <div className="mkf">
        <div className="mf-whys" role="radiogroup" aria-label="Reason">
          {[...(ask?.picks ?? []), 'own'].map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={pick === p}
              className="mf-btn sm"
              onClick={() => setPick(p)}
            >
              {p === 'own' ? 'Something else' : p}
            </button>
          ))}
        </div>
      </div>
      {pick === 'own' ? (
        <Field label="Reason" error={error || undefined}>
          {({ id }) => <Input id={id} value={own} maxLength={500} onChange={(e) => setOwn(e.target.value)} />}
        </Field>
      ) : error ? (
        <p className="err">{error}</p>
      ) : null}
    </RichDialog>
  );
}

/** The prototype's `.empty`: a dashed box with one line. */
const Empty = ({ children }: { children: ReactNode }) => <div className="mf-mempty">{children}</div>;

export function MarketModeration() {
  const account = useAccount();
  const admin = account.data?.admin ?? false;
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('reports');
  const [ask, setAsk] = useState<Ask | null>(null);
  // players never ask for the admin queue
  const queue = useQuery({ ...queueQuery, enabled: admin });
  const mod = useQuery({ queryKey: modKey, queryFn: getModeration, enabled: admin, retry: false });
  if (account.isPending) return <Skeleton w="100%" h={320} />;
  if (!admin)
    return (
      <EmptyState icon="shield" title="Only admins can see moderation">
        <Link className="lnk" to="/market">
          Back to the Marketplace
        </Link>
      </EmptyState>
    );
  if (queue.isPending || mod.isPending) return <Skeleton w="100%" h={320} />;
  if (!queue.data || !mod.data)
    return (
      <EmptyState icon="shield" title="Moderation comes with the marketplace update">
        Update the H0rizon extension on this panel to moderate reviews, uploads and blocked add-ons here.
      </EmptyState>
    );
  const reports = queue.data.reports;
  const subs = queue.data.presets;
  const m = mod.data;
  // how many open reports are about the same thing (the prototype's "4 reports")
  const sameTarget = new Map<string, number>();
  for (const r of reports) {
    const k = `${r.target_kind}:${r.target_ref}`;
    sameTarget.set(k, (sameTarget.get(k) ?? 0) + 1);
  }
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: adminKey.queue }),
      qc.invalidateQueries({ queryKey: modKey }),
      qc.invalidateQueries({ queryKey: auditKey }),
      qc.invalidateQueries({ queryKey: ['market', 'reviews'] }),
    ]);
  };
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast({ title: done, tone: 'ok' });
      await refresh();
    } catch (e) {
      toast({ title: errText(e), tone: 'error' });
    }
  };
  const tiles: [Tab, string, number, ModIconName | IconName][] = [
    ['reports', 'Reports', reports.length, 'flag'],
    ['held', 'Held reviews', m.held.length, 'inbox'],
    ['subs', 'Submissions', subs.length, 'upload'],
    ['blocked', 'Blocked', m.blocked.length, 'ban'],
  ];
  return (
    <div className="mkf mf-mod">
      <div className="mf-msec">
        <h2>Moderation</h2>
        <p>Reports, reviews, uploads and blocked add-ons for this panel</p>
      </div>
      <div className="mf-mtiles">
        {tiles.map(([k, label, n, icon]) => (
          <button key={k} type="button" className={`mf-mtile${n ? ' hot' : ''}`} onClick={() => setTab(k)}>
            <span className="ic">
              <Ic name={icon} />
            </span>
            <b className="num">{n}</b>
            <small>{label}</small>
          </button>
        ))}
      </div>
      <div className="mf-itabs">
        <Tabs
          label="Moderation"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'reports', label: 'Reports', count: reports.length },
            { value: 'held', label: 'Held reviews', count: m.held.length },
            { value: 'subs', label: 'Submissions', count: subs.length },
            { value: 'blocked', label: 'Blocked', count: m.blocked.length },
            { value: 'audit', label: 'Audit log' },
            { value: 'rules', label: 'Rules' },
          ]}
        >
          <TabPanel value="reports">
            {reports.length ? (
              reports.map((r) => (
                <ReportCard
                  key={r.id}
                  r={r}
                  count={sameTarget.get(`${r.target_kind}:${r.target_ref}`) ?? 1}
                  act={act}
                  setAsk={setAsk}
                />
              ))
            ) : (
              <Empty>No open reports. Nice.</Empty>
            )}
          </TabPanel>
          <TabPanel value="held">
            {m.held.length ? (
              m.held.map((h) => <HeldCard key={h.id} h={h} act={act} />)
            ) : (
              <Empty>No reviews waiting.</Empty>
            )}
          </TabPanel>
          <TabPanel value="subs">
            {subs.length ? (
              subs.map((s) => (
                <SubmissionCard key={s.preset.id} s={s} blocked={m.blocked} act={act} setAsk={setAsk} />
              ))
            ) : (
              <Empty>Nothing to review.</Empty>
            )}
          </TabPanel>
          <TabPanel value="blocked">
            <Blocked m={m} act={act} />
          </TabPanel>
          <TabPanel value="audit">
            <Audit />
          </TabPanel>
          <TabPanel value="rules">
            <Rules rules={m.rules} onSaved={refresh} />
          </TabPanel>
        </Tabs>
      </div>
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, done: string) => Promise<void>;

/** The prototype's `.mcard`: icon, title (with chips), meta on the right; the reason block and actions indented. */
function Card({
  icon,
  head,
  chips,
  meta,
  children,
  actions,
}: {
  icon: ModIconName | IconName;
  head: ReactNode;
  chips?: ReactNode;
  meta: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <article className="mf-mcard">
      <div className="mf-mh">
        <span className="ic">
          <Ic name={icon} />
        </span>
        <b>{head}</b>
        {chips}
        <span className="mt">{meta}</span>
      </div>
      {children ? <div className="mf-mreason">{children}</div> : null}
      <div className="mf-ma">{actions}</div>
    </article>
  );
}

function Quote({ rating, body }: { rating: number | null | undefined; body: string | null | undefined }) {
  return (
    <blockquote className="mf-quote">
      {rating ? <Stars value={rating} /> : null} {body || <i className="mf-dim">No text, just stars</i>}
    </blockquote>
  );
}

const reportsText = (n: number) => `${n} report${n === 1 ? '' : 's'}`;

function ReportCard({
  r,
  count,
  act,
  setAsk,
}: {
  r: MarketReport;
  count: number;
  act: Act;
  setAsk: (a: Ask) => void;
}) {
  const close = (resolution: string) => resolveReport(r.id, resolution);
  const listing = r.target_kind === 'listing' ? listingRef(r.target_ref) : null;
  const detail = useDetail(listing?.provider ?? '', listing?.id);
  const title = detail.title;
  const meta = `${ago(r.created_at)} · ${reportsText(count)} · from ${r.reporter_name || 'a deleted account'}`;
  const reason = <span className="mf-chip rd">{REASON[r.reason] ?? r.reason}</span>;
  const note = r.body ? <p>{r.body}</p> : null;
  const dismiss = (
    <button
      type="button"
      className="mf-btn sm"
      onClick={() => act(() => close('Dismissed'), 'Report dismissed')}
    >
      Dismiss
    </button>
  );
  if (r.target_kind === 'review') {
    const rv = r.review;
    const who = rv?.user_name || 'someone';
    const gone = !rv || rv.hidden;
    return (
      <Card
        icon="message"
        head={
          rv?.project_id ? (
            <>
              Review of <ItemLink provider={rv.provider} id={rv.project_id} /> by {who}
            </>
          ) : (
            'A review'
          )
        }
        meta={meta}
        actions={
          gone ? (
            <button
              type="button"
              className="mf-btn sm"
              onClick={() => act(() => close('Already removed'), 'Report closed')}
            >
              Already removed · close
            </button>
          ) : (
            <>
              <button
                type="button"
                className="mf-btn sm dng"
                onClick={() =>
                  act(async () => {
                    await hideReview(r.target_ref, REASON[r.reason] ?? r.reason);
                    await close('Review removed');
                  }, 'Review removed')
                }
              >
                Remove review
              </button>
              <button
                type="button"
                className="mf-btn sm dng"
                onClick={() =>
                  setAsk({
                    title: `Stop ${who} reviewing`,
                    picks: ['Spam or advertising', 'Abusive', 'Fake reviews'],
                    action: 'Remove and stop them',
                    danger: true,
                    run: (reason) =>
                      act(async () => {
                        await banReviewer(r.target_ref, reason);
                        await close('Review removed, reviewer stopped');
                      }, `Review removed · ${who} can’t review any more`),
                  })
                }
              >
                Remove and stop {who} reviewing
              </button>
              <button
                type="button"
                className="mf-btn sm"
                onClick={() => act(() => close('Kept'), 'Kept the review')}
              >
                Keep it
              </button>
            </>
          )
        }
      >
        {reason}
        {gone ? <p>This review is gone already.</p> : <Quote rating={rv.rating} body={rv.body} />}
        {note}
      </Card>
    );
  }
  if (listing)
    return (
      <Card
        icon="box"
        head={
          <>
            Add-on <ItemLink provider={listing.provider} id={listing.id} />
            {detail.author ? ` by ${detail.author}` : null}
          </>
        }
        meta={meta}
        actions={
          <>
            <button
              type="button"
              className="mf-btn sm dng"
              onClick={() =>
                setAsk({
                  title: `Block ${title} on this panel`,
                  picks: ['Malware or backdoor', 'Breaks servers', 'License problem'],
                  action: 'Block',
                  danger: true,
                  run: (reason) =>
                    act(async () => {
                      await blockListing({
                        provider: listing.provider,
                        project_id: listing.id,
                        title,
                        reason,
                      });
                      await close(`Blocked: ${reason}`);
                    }, `${title} is blocked: nobody can install it`),
                })
              }
            >
              Block add-on
            </button>
            {dismiss}
          </>
        }
      >
        {reason}
        {note}
      </Card>
    );
  if (r.target_kind === 'preset')
    return (
      <Card
        icon="layers"
        head={
          <>
            Preset <ItemLink provider="local" id={r.target_ref} />
          </>
        }
        meta={meta}
        actions={
          <>
            <button
              type="button"
              className="mf-btn sm dng"
              onClick={() =>
                setAsk({
                  title: `Remove the preset ${r.target_ref}`,
                  picks: ['Malware or backdoor', 'Broken', 'Someone else’s work'],
                  action: 'Remove preset',
                  danger: true,
                  run: (reason) =>
                    act(async () => {
                      await moderatePreset(r.target_ref, 'remove', reason);
                      await close(`Preset removed: ${reason}`);
                    }, 'Preset removed'),
                })
              }
            >
              Remove preset
            </button>
            {dismiss}
          </>
        }
      >
        {reason}
        {note}
      </Card>
    );
  // a creator: ours (a publisher uuid) can be suspended; a creator elsewhere can only be dismissed here
  const local = r.target_kind === 'publisher' && !r.target_ref.includes('/');
  return (
    <Card
      icon="users"
      head={
        local ? (
          'A creator on this panel'
        ) : (
          <>
            Creator <span className="mono">{r.target_ref}</span>
          </>
        )
      }
      meta={meta}
      actions={
        <>
          {local ? (
            <button
              type="button"
              className="mf-btn sm dng"
              onClick={() =>
                setAsk({
                  title: 'Suspend this creator',
                  picks: ['Impersonation', 'Spam', 'Stolen projects', 'Abusive'],
                  action: 'Suspend',
                  danger: true,
                  run: (reason) =>
                    act(async () => {
                      await moderatePublisher(r.target_ref, 'suspend', reason);
                      await close(`Creator suspended: ${reason}`);
                    }, 'Creator suspended: their presets are hidden'),
                })
              }
            >
              Suspend creator
            </button>
          ) : null}
          {dismiss}
        </>
      }
    >
      {reason}
      {note}
    </Card>
  );
}

function HeldCard({ h, act }: { h: HeldReview; act: Act }) {
  return (
    <Card
      icon="message"
      head={
        <>
          {h.user_name || 'Someone'} on <ItemLink provider={h.provider} id={h.project_id} />
        </>
      }
      chips={<span className="mf-chip wn">{h.reason || 'Held'}</span>}
      meta={ago(h.held_at)}
      actions={
        <>
          <button
            type="button"
            className="mf-btn sm"
            onClick={() => act(() => publishReview(h.id), 'Review published')}
          >
            <Icon name="check" size={13} />
            Publish
          </button>
          <button
            type="button"
            className="mf-btn sm dng"
            onClick={() => act(() => hideReview(h.id, `Rejected: ${h.reason || 'held'}`), 'Review rejected')}
          >
            Reject
          </button>
        </>
      }
    >
      <Quote rating={h.rating} body={h.body} />
    </Card>
  );
}

function SubmissionCard({
  s,
  blocked,
  act,
  setAsk,
}: {
  s: QueueItem;
  blocked: BlockedItem[];
  act: Act;
  setAsk: (a: Ask) => void;
}) {
  const p = s.preset;
  const comps = s.manifest?.components ?? [];
  const flags = useQuery({
    queryKey: ['admin', 'market', 'scan', p.id, s.version],
    queryFn: () =>
      checkFlags(
        comps
          .filter((c) => PROVIDERS.has(c.provider))
          .map((c) => ({ provider: c.provider as ProviderId, project_id: c.project })),
      ),
    retry: false,
    staleTime: 60_000,
  });
  const bad = new Set(
    [
      ...(flags.data ?? [])
        .filter((f) => f.level === 'malicious')
        .map((f) => `${f.provider}:${f.project_id}`),
      ...blocked.map((b) => `${b.provider}:${b.project_id}`),
    ].filter(Boolean),
  );
  const hits = comps.filter((c) => bad.has(`${c.provider}:${c.project}`));
  const scan = flags.isPending
    ? 'Scanning…'
    : hits.length
      ? `Flagged: includes ${hits.map((c) => c.title || c.project).join(', ')}, which ${hits.length === 1 ? 'is' : 'are'} blocked`
      : 'Clean';
  return (
    <Card
      icon="layers"
      head={p.name}
      chips={
        <>
          <span className="mf-chip dm">{p.kind === 'bundle' ? 'Bundle' : 'Preset'}</span>
          <span className={`mf-chip ${hits.length ? 'rd' : flags.isPending ? 'dm' : 'ok'}`}>
            <Ic name={hits.length ? 'warn' : 'shield'} size={12} />
            {scan}
          </span>
        </>
      }
      meta={
        <>
          {ago(s.submitted_at)} · version {s.version} · by {p.publisher.name}
        </>
      }
      actions={
        <>
          <button
            type="button"
            className={`mf-btn sm${hits.length ? '' : ' pri'}`}
            onClick={() => act(() => moderatePreset(p.id, 'approve'), `${p.name} is published in Presets`)}
          >
            <Icon name="check" size={13} />
            Approve and publish
          </button>
          <button
            type="button"
            className="mf-btn sm dng"
            onClick={() =>
              setAsk({
                title: `Reject ${p.name}`,
                picks: ['Missing description', 'Secrets included', 'Broken on this version', 'Not original'],
                action: 'Reject',
                danger: true,
                run: (reason) => act(() => moderatePreset(p.id, 'reject', reason), `${p.name} rejected`),
              })
            }
          >
            Reject
          </button>
          <Link className="mf-btn sm" to="/manage/market">
            Full review
          </Link>
        </>
      }
    >
      {p.summary ? <p>{p.summary}</p> : null}
      {comps.length ? (
        <div className="mf-mcomps">
          {comps.map((c) => (
            <span key={c.id} className={`mf-chip ${bad.has(`${c.provider}:${c.project}`) ? 'rd' : 'dm'}`}>
              <Px name={c.title || c.project} size={14} r={4} />
              {c.title || c.project}
            </span>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

/** A blocked add-on's row (the prototype's `.crow`): its real icon when the source has one, else the pixel face. */
function BlockedRow({ b, act }: { b: BlockedItem; act: Act }) {
  const d = useDetail(b.provider, b.project_id);
  const name = b.title || d.title;
  return (
    <div className="mf-crow">
      <span className="n">
        <Ic name="ban" size={14} />
      </span>
      {d.icon ? (
        <img className="mf-crow-ico" src={d.icon} alt="" width={40} height={40} loading="lazy" />
      ) : (
        <Px name={name} size={40} r={10} />
      )}
      <span className="who">
        <b>
          <ItemLink provider={b.provider} id={b.project_id} label={b.title} />
        </b>{' '}
        <small>
          {d.author ? `${d.author} · ` : ''}
          {b.reason} · {b.by || 'an admin'}, {ago(b.created_at)}
        </small>
      </span>
      <span className="mf-chip rd">Can’t be installed</span>
      <button
        type="button"
        className="mf-btn xs"
        onClick={() =>
          act(() => unblockListing(b.provider, b.project_id), `${b.title} can be installed again`)
        }
      >
        Unblock
      </button>
    </div>
  );
}

function Blocked({
  m,
  act,
}: {
  m: {
    blocked: BlockedItem[];
    bans: { user_uuid: string; user_name: string; reason: string; created_at: string }[];
  };
  act: Act;
}) {
  return (
    <>
      {m.blocked.length ? (
        <section aria-label="Blocked add-ons">
          {m.blocked.map((b) => (
            <BlockedRow key={`${b.provider}/${b.project_id}`} b={b} act={act} />
          ))}
        </section>
      ) : (
        <Empty>Nothing is blocked.</Empty>
      )}
      {m.bans.length ? (
        <>
          <div className="mf-msec">
            <h2 className="sm">Can’t post reviews</h2>
          </div>
          <section aria-label="People who can’t post reviews">
            {m.bans.map((b) => {
              const who = b.user_name || 'Deleted account';
              return (
                <div key={b.user_uuid} className="mf-crow">
                  <span className="n">
                    <Ic name="ban" size={14} />
                  </span>
                  <span
                    className="mf-crow-av"
                    style={{ background: `hsl(${hueOf(who)} 35% 22%)` }}
                    aria-hidden="true"
                  >
                    {who.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="who">
                    <b>{who}</b>{' '}
                    <small>
                      {b.reason} · {ago(b.created_at)}
                    </small>
                  </span>
                  <span className="mf-chip rd">Can’t review</span>
                  <button
                    type="button"
                    className="mf-btn xs"
                    onClick={() =>
                      act(() => unbanReviewer(b.user_uuid), `${b.user_name || 'They'} can review again`)
                    }
                  >
                    Let them review
                  </button>
                </div>
              );
            })}
          </section>
        </>
      ) : null}
    </>
  );
}

const PRESET_ACTION: Record<string, string> = {
  approve: 'Approved',
  reject: 'Rejected',
  remove: 'Removed',
  official: 'Marked as official',
  unofficial: 'Removed the official mark from',
  'verify-build': 'Verified the build of',
};
const PUBLISHER_ACTION: Record<string, string> = {
  verify_publisher: 'Verified a creator',
  unverify_publisher: 'Removed a creator’s verified badge',
  suspend_publisher: 'Suspended a creator',
  unsuspend_publisher: 'Let a suspended creator back',
};

function AuditText({ e }: { e: AuditEntry }) {
  const d = e.detail as Record<string, string | number | string[] | null | undefined>;
  const reason = d.reason ? ` (${d.reason})` : '';
  const on =
    typeof d.provider === 'string' && typeof d.project_id === 'string' ? (
      <ItemLink provider={d.provider} id={d.project_id} />
    ) : (
      'an item'
    );
  switch (e.action) {
    case 'hide_review':
      return (
        <>
          Removed a review on {on}
          {reason}
        </>
      );
    case 'ban_reviewer':
      return (
        <>
          Removed a review on {on} and stopped its author reviewing{reason}
        </>
      );
    case 'unban_reviewer':
      return <>Let someone post reviews again</>;
    case 'publish_review':
      return <>Published a held review on {on}</>;
    case 'resolve_report':
      return <>Closed a report: {String(d.resolution ?? '')}</>;
    case 'block':
      return (
        <>
          Blocked {String(d.title ?? '')}
          {reason}
        </>
      );
    case 'unblock':
      return <>Unblocked {String(d.title ?? '')}</>;
    case 'rules':
      return <>Changed the review rules</>;
    case 'publish': {
      const custom = Array.isArray(d.custom) ? d.custom : [];
      return (
        <>Published Discover{custom.length ? `: sections ${custom.map((c) => `“${c}”`).join(', ')}` : ''}</>
      );
    }
  }
  if (PRESET_ACTION[e.action])
    return (
      <>
        {PRESET_ACTION[e.action]} the preset {String(d.slug ?? '')}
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

function Audit() {
  const q = useQuery({ queryKey: auditKey, queryFn: () => getAudit(), retry: false });
  if (q.isPending) return <Skeleton w="100%" h={200} />;
  if (q.isError || !q.data)
    return (
      <Empty>
        The audit log couldn’t be loaded.{' '}
        {q.isError ? errText(q.error) : 'It comes with the marketplace update.'}
      </Empty>
    );
  if (!q.data.length)
    return <Empty>Nothing yet. Every moderation action and Discover change is listed here.</Empty>;
  return (
    <ol className="mf-alog">
      {q.data.map((e) => (
        <li key={e.id}>
          <time dateTime={e.at}>{ago(e.at)}</time>
          <b>{e.who || 'Someone'}</b>
          <span>
            <AuditText e={e} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The prototype's `.setrow`: an optional source logo, the title and line, a switch (or a chip) on the right. */
function SetRow({
  logo,
  title,
  line,
  checked,
  disabled,
  onChange,
  end,
}: {
  logo?: string | null;
  title: string;
  line: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: (v: boolean) => void;
  end?: ReactNode;
}) {
  return (
    <div className="mf-setrow">
      {logo !== undefined ? (
        logo ? (
          <img className="logo" src={logo} alt="" width={18} height={18} />
        ) : (
          <span className="logo" />
        )
      ) : null}
      <span className="txt">
        <b>{title}</b>
        <small>{line}</small>
      </span>
      {onChange ? (
        <span className="end">
          <Switch checked={!!checked} onChange={onChange} label={title} disabled={disabled} />
        </span>
      ) : (
        <span className="end">{end}</span>
      )}
    </div>
  );
}

const SOURCES: { id: string; name: string; note: string | null }[] = [
  { id: 'spigot', name: 'SpigotMC', note: null },
  { id: 'modrinth', name: 'Modrinth', note: 'Modrinth has no reviews, only followers' },
  { id: 'curseforge', name: 'CurseForge', note: 'CurseForge shares likes, not review text' },
  { id: 'hangar', name: 'Hangar', note: 'Hangar has stars (bookmarks), not reviews' },
];

function Rules({ rules, onSaved }: { rules: ModRules; onSaved: () => Promise<void> }) {
  const r = { ...DEFAULT_MOD_RULES, ...rules };
  const [words, setWords] = useState((r.words ?? []).join(', '));
  const [busy, setBusy] = useState(false);
  const save = async (next: ModRules, done = 'Rules saved') => {
    setBusy(true);
    try {
      await putModRules(next);
      toast({ title: done, tone: 'ok' });
      await onSaved();
    } catch (e) {
      toast({ title: errText(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const list = words
    .split(/[,\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const changed = list.join(',') !== (r.words ?? []).join(',');
  return (
    <>
      <div className="mf-mpanel">
        <SetRow
          title="Hold reviews that contain links"
          line="They wait in Held reviews until someone publishes them."
          checked={r.hold_links}
          disabled={busy}
          onChange={(v) => save({ ...r, hold_links: v })}
        />
        <SetRow
          title="Word filter"
          line="Reviews with words on the list are held, not posted."
          checked={r.word_filter}
          disabled={busy}
          onChange={(v) => save({ ...r, word_filter: v })}
        />
        {r.word_filter ? (
          <div className="mf-words">
            <Field
              label="Filtered words"
              aside={<small className="mute">Commas between them · {list.length} / 200</small>}
            >
              {({ id }) => (
                <textarea
                  id={id}
                  className="inp"
                  rows={3}
                  value={words}
                  placeholder="trash, free op, cheap ranks"
                  onChange={(e) => setWords(e.target.value)}
                />
              )}
            </Field>
            <Button
              variant="outline"
              size="sm"
              disabled={!changed || busy}
              onClick={() => save({ ...r, words: list }, 'Word list saved')}
            >
              Save words
            </Button>
          </div>
        ) : null}
        <SetRow
          title="Only people who installed it can review"
          line="Blocks drive-by reviews. Imported reviews aren’t affected."
          checked={r.installed_only}
          disabled={busy}
          onChange={(v) => save({ ...r, installed_only: v })}
        />
      </div>
      <div className="mf-msec">
        <h2 className="sm">Reviews from source sites</h2>
        <p>Shown next to this marketplace’s own reviews</p>
      </div>
      <div className="mf-mpanel">
        {SOURCES.map((s) =>
          s.note ? (
            <SetRow
              key={s.id}
              logo={platformLogo(s.id)}
              title={s.name}
              line={s.note}
              end={<span className="mf-chip dm">Nothing to import</span>}
            />
          ) : (
            <SetRow
              key={s.id}
              logo={platformLogo(s.id)}
              title={s.name}
              line="Imports reviews and ratings"
              checked={r.import_spigot}
              disabled={busy}
              onChange={(v) => save({ ...r, import_spigot: v })}
            />
          ),
        )}
      </div>
    </>
  );
}

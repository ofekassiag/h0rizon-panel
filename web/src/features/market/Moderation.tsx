// Marketplace › Moderation (D-046 phase 3, tools/prototypes/market/fused.html "modPage"): one admin page for reports,
// held reviews, preset submissions, blocked add-ons, the audit log and the review rules. Reuses the v0.8/v0.9 routes
// (queue, hide review, resolve report, moderate preset or publisher) and the phase 3 ones (extension
// src/routes/moderation.rs). Admin › Marketplace › Queue keeps the full preset review with the manifest diff.

import type { ProviderId } from '@h0/core/market';
import { checkFlags, getDetail } from '@h0/core/marketCatalog';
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
  SwitchRow,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useAccount } from '@/api/queries';
import { adminKey, type MarketReport, type QueueItem, queueQuery } from '@/features/admin/api';
import { Stars } from './Community';
import { modKey } from './modCount';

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

/** "provider/project" from a listing report; null for anything else. */
function listingRef(ref: string): { provider: ProviderId; id: string } | null {
  const [p, ...rest] = ref.split('/');
  const id = rest.join('/');
  return p && id && PROVIDERS.has(p) ? { provider: p as ProviderId, id } : null;
}

/** An item's name (the detail query the item page uses, so it's shared). */
function useTitle(provider: string, id: string | null | undefined) {
  const ok = !!id && PROVIDERS.has(provider);
  return (
    useQuery({
      queryKey: ['market', 'detail', provider, id],
      queryFn: ({ signal }) => getDetail(provider as ProviderId, id ?? '', signal),
      enabled: ok,
      retry: false,
      staleTime: 600_000,
    }).data?.title ??
    id ??
    ''
  );
}

function ItemLink({ provider, id }: { provider: string; id: string }) {
  const title = useTitle(provider, id);
  // presets have no item page (they open New instance); show the slug
  if (provider === 'local') return <span className="mono">{id}</span>;
  return (
    <Link className="lnk" to="/market/$provider/$id" params={{ provider, id }}>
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
  const tiles: [Tab, string, number, IconName][] = [
    ['reports', 'Reports', reports.length, 'bell'],
    ['held', 'Held reviews', m.held.length, 'mail'],
    ['subs', 'Submissions', subs.length, 'upload'],
    ['blocked', 'Blocked', m.blocked.length, 'lock'],
  ];
  return (
    <div className="mkf mf-mod">
      <div className="mf-sec-h">
        <h3>Moderation</h3>
        <span className="hint">Reports, reviews, uploads and blocked add-ons for this panel</span>
      </div>
      <div className="mf-mtiles">
        {tiles.map(([k, label, n, icon]) => (
          <button
            key={k}
            type="button"
            className={`mf-mtile${n && k !== 'blocked' ? ' hot' : ''}`}
            onClick={() => setTab(k)}
          >
            <Icon name={icon} size={16} />
            <b className="num">{n}</b>
            <small>{label}</small>
          </button>
        ))}
      </div>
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
          <div className="mf-mlist">
            {reports.length ? (
              reports.map((r) => <ReportCard key={r.id} r={r} act={act} setAsk={setAsk} />)
            ) : (
              <EmptyState icon="check" title="No open reports" small>
                Reports people send about add-ons, reviews, presets and creators show up here.
              </EmptyState>
            )}
          </div>
        </TabPanel>
        <TabPanel value="held">
          <div className="mf-mlist">
            {m.held.length ? (
              m.held.map((h) => <HeldCard key={h.id} h={h} act={act} />)
            ) : (
              <EmptyState icon="check" title="No reviews waiting" small>
                Reviews the rules hold (a link, a filtered word) wait here until someone publishes them.
              </EmptyState>
            )}
          </div>
        </TabPanel>
        <TabPanel value="subs">
          <div className="mf-mlist">
            {subs.length ? (
              subs.map((s) => (
                <SubmissionCard key={s.preset.id} s={s} blocked={m.blocked} act={act} setAsk={setAsk} />
              ))
            ) : (
              <EmptyState icon="check" title="Nothing to review" small>
                Presets people submit wait here until a moderator approves them.
              </EmptyState>
            )}
          </div>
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
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, done: string) => Promise<void>;

function Card({
  icon,
  head,
  chips,
  meta,
  children,
  actions,
}: {
  icon: IconName;
  head: React.ReactNode;
  chips?: React.ReactNode;
  meta: string;
  children?: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <article className="mf-mcard">
      <div className="mf-mh">
        <Icon name={icon} size={16} />
        <b>{head}</b>
        {chips}
        <span className="mt">{meta}</span>
      </div>
      {children ? <div className="mf-mbody">{children}</div> : null}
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

function ReportCard({ r, act, setAsk }: { r: MarketReport; act: Act; setAsk: (a: Ask) => void }) {
  const close = (resolution: string) => resolveReport(r.id, resolution);
  const listing = r.target_kind === 'listing' ? listingRef(r.target_ref) : null;
  const title = useTitle(listing?.provider ?? '', listing?.id);
  const meta = `${ago(r.created_at)} · from ${r.reporter_name || 'a deleted account'}`;
  const chips = <span className="mf-chip wn">{REASON[r.reason] ?? r.reason}</span>;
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
        icon="mail"
        head={
          rv?.project_id ? (
            <>
              Review of <ItemLink provider={rv.provider} id={rv.project_id} /> by {who}
            </>
          ) : (
            'A review'
          )
        }
        chips={chips}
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
        {gone ? (
          <p className="mf-dim">This review is gone already.</p>
        ) : (
          <Quote rating={rv.rating} body={rv.body} />
        )}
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
          </>
        }
        chips={chips}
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
        chips={chips}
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
      chips={chips}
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
      {note}
    </Card>
  );
}

function HeldCard({ h, act }: { h: HeldReview; act: Act }) {
  return (
    <Card
      icon="mail"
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
            className="mf-btn sm pri"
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
          <span className="mf-chip">{p.kind === 'bundle' ? 'Bundle' : 'Preset'}</span>
          <span className={`mf-chip ${hits.length ? 'wn' : flags.isPending ? '' : 'ok'}`}>
            <Icon name={hits.length ? 'x' : 'shield'} size={12} />
            {scan}
          </span>
        </>
      }
      meta={`${ago(s.submitted_at)} · version ${s.version} · by ${p.publisher.name}`}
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
            <span key={c.id} className={`mf-chip${bad.has(`${c.provider}:${c.project}`) ? ' wn' : ''}`}>
              {c.title || c.project}
            </span>
          ))}
        </div>
      ) : null}
    </Card>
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
    <div className="mf-mlist">
      {m.blocked.length ? (
        <section className="mf-box mf-mrows" aria-label="Blocked add-ons">
          {m.blocked.map((b) => (
            <div key={`${b.provider}/${b.project_id}`} className="mf-mrow">
              <Icon name="lock" size={14} />
              <span className="grow">
                <b>
                  <ItemLink provider={b.provider} id={b.project_id} />
                </b>
                <small>
                  {b.reason} · {b.by || 'an admin'}, {ago(b.created_at)}
                </small>
              </span>
              <span className="mf-chip no">Can’t be installed</span>
              <button
                type="button"
                className="mf-btn sm"
                onClick={() =>
                  act(() => unblockListing(b.provider, b.project_id), `${b.title} can be installed again`)
                }
              >
                Unblock
              </button>
            </div>
          ))}
        </section>
      ) : (
        <EmptyState icon="check" title="Nothing is blocked" small>
          Block an add-on from a report. Blocked add-ons can’t be installed on any server here.
        </EmptyState>
      )}
      {m.bans.length ? (
        <>
          <div className="mf-sec-h">
            <h3 className="mf-h4">Can’t post reviews</h3>
          </div>
          <section className="mf-box mf-mrows" aria-label="People who can’t post reviews">
            {m.bans.map((b) => (
              <div key={b.user_uuid} className="mf-mrow">
                <Icon name="users" size={14} />
                <span className="grow">
                  <b>{b.user_name || 'Deleted account'}</b>
                  <small>
                    {b.reason} · {ago(b.created_at)}
                  </small>
                </span>
                <button
                  type="button"
                  className="mf-btn sm"
                  onClick={() =>
                    act(() => unbanReviewer(b.user_uuid), `${b.user_name || 'They'} can review again`)
                  }
                >
                  Let them review
                </button>
              </div>
            ))}
          </section>
        </>
      ) : null}
    </div>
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
      <EmptyState icon="clock" title="The audit log couldn’t be loaded" small>
        {q.isError ? errText(q.error) : 'It comes with the marketplace update.'}
      </EmptyState>
    );
  if (!q.data.length)
    return (
      <EmptyState icon="clock" title="Nothing yet" small>
        Every moderation action and Discover change is listed here.
      </EmptyState>
    );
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
    <div className="mf-mlist">
      <div className="mf-box mf-rules">
        <SwitchRow
          title="Hold reviews that contain links"
          description="They wait in Held reviews until someone publishes them."
          checked={r.hold_links}
          disabled={busy}
          onChange={(v) => save({ ...r, hold_links: v })}
        />
        <SwitchRow
          title="Word filter"
          description="Reviews with words on the list are held, not posted."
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
        <SwitchRow
          title="Only people who installed it can review"
          description="Blocks drive-by reviews. Imported reviews aren’t affected."
          checked={r.installed_only}
          disabled={busy}
          onChange={(v) => save({ ...r, installed_only: v })}
        />
      </div>
      <div className="mf-sec-h">
        <h3 className="mf-h4">Reviews from source sites</h3>
        <span className="hint">Shown next to this marketplace’s own reviews</span>
      </div>
      <div className="mf-box mf-rules">
        {SOURCES.map((s) =>
          s.note ? (
            <div key={s.id} className="swr">
              <div className="grow">
                <b>{s.name}</b>
                <small className="hint" style={{ display: 'block' }}>
                  {s.note}
                </small>
              </div>
              <span className="mf-chip no">Nothing to import</span>
            </div>
          ) : (
            <SwitchRow
              key={s.id}
              title={s.name}
              description="Shows SpigotMC’s reviews and ratings on SpigotMC plugins"
              checked={r.import_spigot}
              disabled={busy}
              onChange={(v) => save({ ...r, import_spigot: v })}
            />
          ),
        )}
      </div>
    </div>
  );
}

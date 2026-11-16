// Admin › Marketplace moderation (design system AdminModeration): the queue page (`.mq`) and the review dialog
// (`.rdlg-xl` → `.mrv`) moved through with J / K / A. Extension routes only [Verified: extension src/routes/presets.rs
// `admin::queue` / `admin::moderate` (approve, reject — needs a reason —, remove), src/routes/community.rs
// (reports/{id}/resolve {resolution 1–500}, publishers/{uuid}/{verify|unverify|suspend|unsuspend})].
import type { Manifest, ManifestComponent } from '@h0/core/marketPresets';
import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  Icon,
  Menu,
  RichDialog,
  Skeleton,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { adminKey, h0json, type MarketReport, marketAdmin, type QueueItem, useMarketQueueData } from './api';

type Tab = 'queue' | 'reports';
type Decision = 'approve' | 'hide' | 'reject';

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

/** The preview's gradient tile, from the name, when the item has no cover. */
function Tile({ p, className = 'tile' }: { p: QueueItem['preset']; className?: string }) {
  return (
    <span className={className} style={tile(p.name, p.cover_url)}>
      {p.cover_url ? null : <Icon name={p.kind === 'bundle' ? 'box' : 'layers'} size={16} />}
    </span>
  );
}
function tile(name: string, cover: string | null): CSSProperties {
  if (cover) return { backgroundImage: `url(${cover})`, backgroundSize: 'cover' };
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { background: `linear-gradient(135deg,hsl(${h} 55% 45%),hsl(${h + 40} 50% 30%))` };
}
/** The preview's short times: "2 h ago", "1 day ago". */
function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return d === 1 ? '1 day ago' : `${d} days ago`;
}
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const isUpdate = (q: QueueItem) => !!q.preset.version && q.preset.version !== q.version;
const reportsFor = (q: QueueItem, reports: MarketReport[]) =>
  reports.filter(
    (r) => r.target_kind === 'preset' && (r.target_ref === q.preset.id || r.target_ref === q.preset.slug),
  );
const hours = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 60
    ? `${m} min`
    : m < 48 * 60
      ? `${Math.floor(m / 60)} h ${m % 60} m`
      : `${Math.round(m / 1440)} days`;
};

export function AdminModeration() {
  const q = useMarketQueueData();
  const [tab, setTab] = useState<Tab>('queue');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const items = q.data?.presets ?? [];
  const reports = q.data?.reports ?? [];
  const shown = useMemo(() => {
    const f = find.trim().toLowerCase();
    return f
      ? items.filter((i) => `${i.preset.name} ${i.preset.publisher.name}`.toLowerCase().includes(f))
      : items;
  }, [items, find]);
  const now = Date.now();
  const waits = items.map((i) => now - new Date(i.submitted_at).getTime());
  const oldest = waits.length ? Math.max(...waits) : 0;
  const avg = waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : 0;
  const updates = items.filter(isUpdate).length;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/market">
          Marketplace
        </Link>
        <Icon name="chevr" size={14} />
        <span>Queue</span>
      </nav>
      <div className="mq">
        <div className="ahd">
          <div className="grow">
            <h2>Moderation queue</h2>
            <div className="meta">
              <span>
                <Icon name="store" size={13} />
                Marketplace
              </span>
              <span>{items.length} waiting</span>
              {items.length ? <span>Oldest {hours(oldest)}</span> : null}
            </div>
          </div>
          <div className="acts">
            <Button variant="primary" icon="play" disabled={!shown.length} onClick={() => setOpen(0)}>
              Start reviewing
            </Button>
          </div>
        </div>
        {q.isLoading ? (
          <Skeleton w="100%" h={260} />
        ) : q.data === null ? (
          <EmptyState icon="store" title="The queue isn’t available">
            It needs the H0rizon extension and the Settings permission.
          </EmptyState>
        ) : (
          <>
            <div className="mq-k">
              <div>
                <small>Waiting</small>
                <b>{items.length}</b>
                <span>
                  {updates} {updates === 1 ? 'update' : 'updates'}, {items.length - updates} new
                </span>
              </div>
              <div>
                <small>Reports open</small>
                <b>{reports.length}</b>
                <span>{reports.filter((r) => r.reason === 'malware').length} about malware</span>
              </div>
              <div>
                <small>Oldest waiting</small>
                <b>{items.length ? hours(oldest) : '—'}</b>
                <span>Goal: under 24 h</span>
              </div>
              <div>
                <small>Average wait</small>
                <b>{items.length ? hours(avg) : '—'}</b>
                <span>Of what is waiting now</span>
              </div>
            </div>
            <div className="mq-tb">
              <Tabs
                label="Moderation"
                value={tab}
                onChange={setTab}
                items={[
                  { value: 'queue', label: 'Queue', count: items.length },
                  { value: 'reports', label: 'Reports', count: reports.length },
                ]}
              >
                {tab === 'queue' ? (
                  <div className="spill">
                    <Icon name="search" size={14} />
                    <input
                      placeholder="Find an item or publisher"
                      aria-label="Find"
                      value={find}
                      onChange={(e) => setFind(e.target.value)}
                    />
                  </div>
                ) : null}
                <TabPanel value={tab}>
                  {tab === 'queue' ? (
                    <QueueTable items={shown} reports={reports} onReview={setOpen} />
                  ) : (
                    <ReportsTable reports={reports} />
                  )}
                </TabPanel>
              </Tabs>
            </div>
            {tab === 'queue' ? (
              <span className="hint">
                Approved updates reach every server that applied the preset the next time its owner updates.
              </span>
            ) : null}
          </>
        )}
      </div>
      {open !== null && shown[open] ? (
        <Review
          items={shown}
          index={open}
          reports={reports}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

function QueueTable({
  items,
  reports,
  onReview,
}: {
  items: QueueItem[];
  reports: MarketReport[];
  onReview: (i: number) => void;
}) {
  if (!items.length)
    return (
      <div className="acard">
        <EmptyState icon="check" title="Nothing waiting">
          New presets and updates show up here when their publisher submits them.
        </EmptyState>
      </div>
    );
  return (
    <div className="acard atb mq-t">
      <div className="r h">
        <span>Item</span>
        <span>Publisher</span>
        <span>Submitted</span>
        <span>Signals</span>
        <span>Status</span>
        <span>
          <span className="h0-sr">Review</span>
        </span>
      </div>
      {items.map((it, i) => {
        const rep = reportsFor(it, reports).length;
        return (
          <div className={i === 0 ? 'r sel' : 'r'} key={it.version_id ?? `${it.preset.id}:${it.version}`}>
            <span className="it">
              <Tile p={it.preset} />
              <span style={{ minWidth: 0 }}>
                <b>{it.preset.name}</b>
                <small>
                  {isUpdate(it) ? `${it.preset.version} → ${it.version}` : it.version} ·{' '}
                  {KIND[it.preset.kind]}
                </small>
              </span>
            </span>
            <span className="pb">
              <span>{it.preset.publisher.name}</span>
              <small>
                {it.preset.publisher.verified ? 'Verified publisher' : isUpdate(it) ? 'Update' : 'New item'}
              </small>
            </span>
            <span className="mute">{ago(it.submitted_at)}</span>
            <span className="sig">
              {rep ? (
                <span className="atag">
                  <Icon name="help" size={12} />
                  {rep === 1 ? '1 report' : `${rep} reports`}
                </span>
              ) : null}
              {it.manifest?.world ? (
                <span className="atag">
                  <Icon name="box" size={12} />
                  World included
                </span>
              ) : null}
              <span className="atag">
                <Icon name="plug" size={12} />
                {it.manifest?.components?.length ?? 0}{' '}
                {it.manifest?.components?.length === 1 ? 'add-on' : 'add-ons'}
              </span>
            </span>
            <span>
              <span className="chip">
                <span className={rep ? 'dot error' : 'dot prog'} />
                {rep ? 'Needs a look' : 'Pending'}
              </span>
            </span>
            <span>
              <Button
                variant={i === 0 ? 'primary' : 'outline'}
                size="sm"
                aria-label={`Review ${it.preset.name}`}
                onClick={() => onReview(i)}
              >
                Review
              </Button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

const REASON: Record<string, string> = {
  malware: 'Malware',
  broken: 'Broken',
  spam: 'Spam',
  inappropriate: 'Inappropriate',
  copyright: 'Copyright',
  other: 'Other',
};

function ReportsTable({ reports }: { reports: MarketReport[] }) {
  const [resolve, setResolve] = useState<MarketReport | null>(null);
  if (!reports.length)
    return (
      <div className="acard">
        <EmptyState icon="check" title="No open reports">
          Reports people send about presets, reviews and publishers show up here.
        </EmptyState>
      </div>
    );
  return (
    <>
      <div className="acard atb mq-t mq-rp">
        <div className="r h">
          <span>Report</span>
          <span>From</span>
          <span>Sent</span>
          <span>Reason</span>
          <span>About</span>
          <span>
            <span className="h0-sr">Resolve</span>
          </span>
        </div>
        {reports.map((r) => (
          <div className="r" key={r.id}>
            <span className="it">
              <span style={{ minWidth: 0 }}>
                <b>{r.body || REASON[r.reason]}</b>
                <small className="mono">{r.target_ref}</small>
              </span>
            </span>
            <span className="pb">
              <span>{r.reporter_name || 'Deleted account'}</span>
            </span>
            <span className="mute">{ago(r.created_at)}</span>
            <span className="sig">
              <span className="atag">{REASON[r.reason] ?? r.reason}</span>
            </span>
            <span>
              <span className="chip">{r.target_kind[0]?.toUpperCase() + r.target_kind.slice(1)}</span>
            </span>
            <span>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Resolve report ${r.id}`}
                onClick={() => setResolve(r)}
              >
                Resolve
              </Button>
            </span>
          </div>
        ))}
      </div>
      <ResolveDialog report={resolve} onClose={() => setResolve(null)} />
    </>
  );
}

function ResolveDialog({ report, onClose }: { report: MarketReport | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [hide, setHide] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!report) return;
    setBusy(true);
    try {
      if (hide && report.target_kind === 'review')
        await marketAdmin('POST', `reviews/${encodeURIComponent(report.target_ref)}/hide`, {
          reason: text.trim(),
        });
      await marketAdmin('POST', `reports/${encodeURIComponent(report.id)}/resolve`, {
        resolution: text.trim(),
      });
      toast({ title: 'Report resolved', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: adminKey.queue });
      setText('');
      setHide(false);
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
      {report?.target_kind === 'review' ? (
        <Checkbox label="Also hide the review" checked={hide} onChange={setHide} />
      ) : null}
    </RichDialog>
  );
}

interface Publisher {
  publisher: { uuid: string; name: string; verified: boolean; joined?: string; suspended?: boolean };
  presets: unknown[];
}
interface Detail {
  preset: { manifest?: Manifest; current_version?: string; status?: string; gallery?: { url: string }[] };
}

const key = (c: ManifestComponent) => `${c.provider}:${c.project}`;
/** What changed since the published version (`.mrv-df`): + added, − removed, ↻ updated. */
function diff(from: Manifest | undefined, to: Manifest) {
  if (!from) return null;
  const old = new Map(from.components.map((c) => [key(c), c]));
  const now = new Map(to.components.map((c) => [key(c), c]));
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
}: {
  items: QueueItem[];
  index: number;
  reports: MarketReport[];
  onIndex: (i: number) => void;
  onClose: () => void;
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
  // a new item starts with a clean decision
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
      await qc.invalidateQueries({ queryKey: adminKey.queue });
      if (last) onClose();
      else if (index >= items.length - 1) onIndex(index - 1);
    } catch (e) {
      toast({ title: 'Couldn’t save the decision', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // J next, K previous, A approve (README); not while typing the note
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea, input') || e.metaKey || e.ctrlKey || e.altKey || busy) return;
      const k = e.key.toLowerCase();
      if (k === 'j') next();
      else if (k === 'k') prev();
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
  return (
    <RichDialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      tile={<Tile p={p} className="h0-mtile" />}
      title={`${p.name} ${it.version}`}
      description={`${KIND[p.kind]} by ${p.publisher.name} · submitted ${ago(it.submitted_at)} · ${isUpdate(it) ? 'an update' : 'new'}`}
      meta={
        <>
          <span>
            <Icon name="download" size={13} />
            {compact.format(p.downloads)} installs
          </span>
          {p.rating.avg !== null ? (
            <span>
              <Icon name="star" size={13} />
              {p.rating.avg.toFixed(1)}
            </span>
          ) : null}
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
              <Tile p={p} />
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
                {p.rating.avg !== null ? (
                  <span>
                    <Icon name="star" size={13} />
                    {p.rating.avg.toFixed(1)}
                  </span>
                ) : null}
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

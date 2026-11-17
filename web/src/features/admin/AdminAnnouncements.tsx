// Admin › Settings › Announcements (REBUILD_PLAN §2.4: AdminSettings, editor + preview): the list (T1: tone, title,
// where it shows, the window, on/off) and the editor (T3 `.acard` of `.frow` rows beside a live preview that is the
// exact Alert people see). Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/announcements,
// GET/PATCH/DELETE /api/admin/announcements/{announcement}, POST …/duplicate. Who sees it and translations are
// AnnouncementAudience.tsx.
import type { Announcement } from '@h0/core/announcements';
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { Button, ConfirmDialog, EmptyState, Icon, Input, Skeleton, Switch, ToggleGroup, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { AnnouncementPreview } from '@/shell/Announcements';
import { AudienceDialog, Translations } from './AnnouncementAudience';
import { all } from './api';

type Type = Announcement['type'];
interface AdminAnn {
  uuid: string;
  type: Type;
  enabled: boolean;
  enabled_start?: string | null;
  enabled_end?: string | null;
  dismissible: boolean;
  dismissible_end?: string | null;
  title: string;
  title_translations: Record<string, string>;
  content: string;
  content_translations: Record<string, string>;
  locations: unknown[];
  nodes: unknown[];
  backup_configurations: unknown[];
  eggs: unknown[];
  created: string;
}

const KEY = ['admin', 'announcements'] as const;
const TYPES: { value: Type; label: string }[] = [
  { value: 'info', label: 'Info' },
  { value: 'success', label: 'Success' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Error' },
];
const DOT: Record<Type, string> = { info: 'prog', success: 'running', warning: 'starting', error: 'error' };

const scope = (a: AdminAnn) => {
  const parts = [
    a.locations.length && `${a.locations.length} ${a.locations.length === 1 ? 'location' : 'locations'}`,
    a.nodes.length && `${a.nodes.length} ${a.nodes.length === 1 ? 'node' : 'nodes'}`,
    a.eggs.length && `${a.eggs.length} ${a.eggs.length === 1 ? 'egg' : 'eggs'}`,
    a.backup_configurations.length && `${a.backup_configurations.length} backup targets`,
  ].filter(Boolean);
  return parts.length ? `Servers on ${parts.join(', ')}` : 'Everyone';
};
const fmt = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
/** `<input type=datetime-local>` speaks local time without a zone; the API speaks ISO. */
const toLocal = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

export function AnnouncementList() {
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => all<AdminAnn>('/api/admin/announcements', 'announcements'),
  });
  const nav = useNavigate();
  const now = Date.now();
  const live = (a: AdminAnn) =>
    a.enabled &&
    (!a.enabled_start || new Date(a.enabled_start).getTime() <= now) &&
    (!a.enabled_end || new Date(a.enabled_end).getTime() > now);
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/settings/$section" params={{ section: 'general' }}>
          Settings
        </Link>
        <Icon name="chevr" size={14} />
        <span>Announcements</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Announcements <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Notes at the top of every page, or on the servers you pick.</p>
        </div>
        {canAdmin('announcements.create') ? (
          <Link className="pbtn wh" to="/manage/announcements/$id" params={{ id: 'new' }}>
            <Icon name="plus" size={14} />
            New announcement
          </Link>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '120px minmax(0,1.6fr) minmax(0,1fr) minmax(0,1fr)' }}
      >
        <div className="r h">
          <span>Status</span>
          <span>Title</span>
          <span className="x">Shows to</span>
          <span className="x">When</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={120} />
        ) : q.isError ? (
          <div className="erow">
            <b>Announcements aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((a) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the title link is the keyboard path; the row click is a shortcut
            <div
              className={live(a) ? 'r' : 'r off'}
              key={a.uuid}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button,a')) return;
                void nav({ to: '/manage/announcements/$id', params: { id: a.uuid } });
              }}
            >
              <span className="chip">
                <span className={`dot ${live(a) ? DOT[a.type] : ''}`} />
                {live(a) ? 'Showing' : a.enabled ? 'Scheduled' : 'Off'}
              </span>
              <span className="nm">
                <Link to="/manage/announcements/$id" params={{ id: a.uuid }} className="h0-plain">
                  <b>{a.title}</b>
                </Link>
                <small>{TYPES.find((t) => t.value === a.type)?.label}</small>
              </span>
              <span className="x">{scope(a)}</span>
              <span className="x mute">
                {a.enabled_start || a.enabled_end
                  ? [fmt(a.enabled_start) ?? 'Now', fmt(a.enabled_end) ?? 'no end'].join(' → ')
                  : 'Always'}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="bell" title="No announcements">
            Write one to tell everyone about maintenance, news or rules.
          </EmptyState>
        )}
      </div>
    </div>
  );
}

const BLANK: AdminAnn = {
  uuid: 'new',
  type: 'info',
  enabled: true,
  enabled_start: null,
  enabled_end: null,
  dismissible: true,
  dismissible_end: null,
  title: '',
  title_translations: {},
  content: '',
  content_translations: {},
  locations: [],
  nodes: [],
  backup_configurations: [],
  eggs: [],
  created: '',
};

export function AnnouncementDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: [...KEY, id],
    enabled: id !== 'new',
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/announcements/{announcement}', {
          params: { path: { announcement: id } },
        } as never),
      ).then((d) => (d as { announcement: AdminAnn }).announcement),
  });
  if (id === 'new') return <Editor key="new" saved={BLANK} />;
  if (q.isPending) return <Skeleton w="100%" h={320} />;
  if (!q.data)
    return (
      <div className="adm2">
        <EmptyState icon="bell" title="This announcement doesn’t exist">
          <Link to="/manage/announcements">Back to announcements</Link>
        </EmptyState>
      </div>
    );
  return <Editor key={q.data.uuid} saved={q.data} />;
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="frow">
      <div className="fl2">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

function Editor({ saved }: { saved: AdminAnn }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const isNew = saved.uuid === 'new';
  const ro = !canAdmin(isNew ? 'announcements.create' : 'announcements.update');
  const [a, setA] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const set = (p: Partial<AdminAnn>) => setA({ ...a, ...p });
  const FIELDS = [
    'type',
    'enabled',
    'enabled_start',
    'enabled_end',
    'dismissible',
    'dismissible_end',
    'title',
    'content',
    'title_translations',
    'content_translations',
    'locations',
    'nodes',
    'backup_configurations',
    'eggs',
  ] as const;
  const changed = FIELDS.filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(saved[k] ?? null));
  const [aud, setAud] = useState(false);
  const [dup, setDup] = useState(false);
  const badWindow = !!(a.enabled_start && a.enabled_end && a.enabled_end <= a.enabled_start);
  const save = async () => {
    setBusy(true);
    try {
      const fields = Object.fromEntries(FIELDS.map((k) => [k, a[k] ?? null]));
      if (isNew) {
        const r = await unwrap(
          api.POST('/api/admin/announcements', {
            body: fields as never,
          }),
        );
        toast({ title: 'Announcement published', tone: 'ok' });
        const uuid = (r as { announcement?: { uuid: string } }).announcement?.uuid;
        await qc.invalidateQueries({ queryKey: KEY });
        await qc.invalidateQueries({ queryKey: ['announcements'] });
        void nav({ to: '/manage/announcements/$id', params: { id: uuid ?? '' } });
      } else {
        await unwrap(
          api.PATCH('/api/admin/announcements/{announcement}', {
            params: { path: { announcement: saved.uuid } },
            body: Object.fromEntries(changed.map((k) => [k, a[k] ?? null])) as never,
          }),
        );
        toast({ title: 'Announcement saved', tone: 'ok' });
        await qc.invalidateQueries({ queryKey: KEY });
        await qc.invalidateQueries({ queryKey: ['announcements'] });
      }
    } catch (e) {
      toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const duplicate = async () => {
    setDup(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/announcements/{announcement}/duplicate', {
          params: { path: { announcement: saved.uuid } },
        } as never),
      )) as { announcement: { uuid: string } };
      toast({ title: 'Copy made', description: 'It starts switched off.', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      void nav({ to: '/manage/announcements/$id', params: { id: r.announcement.uuid } });
    } catch (e) {
      toast({ title: 'Couldn’t duplicate it', description: (e as Error).message, tone: 'error' });
    } finally {
      setDup(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/announcements/{announcement}', {
          params: { path: { announcement: saved.uuid } },
        } as never),
      );
      toast({ title: 'Announcement deleted', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      await qc.invalidateQueries({ queryKey: ['announcements'] });
      void nav({ to: '/manage/announcements' });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
      setBusy(false);
    }
  };
  const targeted = a.locations.length + a.nodes.length + a.eggs.length + a.backup_configurations.length > 0;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/announcements">
          Announcements
        </Link>
        <Icon name="chevr" size={14} />
        <span>{isNew ? 'New' : saved.title}</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>{isNew ? 'New announcement' : saved.title}</h2>
          <p>
            {isNew ? 'It shows at the top of every page for everyone once you publish it.' : scope(saved)}
          </p>
        </div>
        {isNew || !canAdmin('announcements.create') ? null : (
          <Button variant="outline" icon="copy" busy={dup} onClick={() => void duplicate()}>
            Duplicate
          </Button>
        )}
      </div>
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Preview</h3>
                <small>As it shows at the top of the page.</small>
              </div>
            </div>
            <div style={{ padding: 16 }}>
              <AnnouncementPreview a={{ ...a, uuid: a.uuid } as unknown as Announcement} />
            </div>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Message</h3>
                <small>Markdown works: **bold**, links, lists.</small>
              </div>
            </div>
            <Row label="Kind">
              <ToggleGroup
                label="Kind"
                outline
                value={a.type}
                onChange={(v) => !ro && set({ type: v })}
                options={TYPES}
              />
            </Row>
            <Row label="Title">
              <Input
                aria-label="Title"
                disabled={ro}
                value={a.title}
                onChange={(e) => set({ title: e.target.value })}
              />
            </Row>
            <Row label="Text" hint="Optional.">
              <textarea
                aria-label="Text"
                className="inp"
                rows={5}
                disabled={ro}
                value={a.content}
                onChange={(e) => set({ content: e.target.value })}
              />
            </Row>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>When and how</h3>
                <small>Times are in your time zone.</small>
              </div>
            </div>
            <Row label="Show it">
              <Switch
                label="Show it"
                checked={a.enabled}
                disabled={ro}
                onChange={(enabled) => set({ enabled })}
              />
            </Row>
            <Row label="From" hint="Empty: right away.">
              <Input
                aria-label="From"
                type="datetime-local"
                disabled={ro}
                value={toLocal(a.enabled_start)}
                onChange={(e) => set({ enabled_start: fromLocal(e.target.value) })}
              />
            </Row>
            <Row label="Until" hint={badWindow ? 'Must be after From.' : 'Empty: until you turn it off.'}>
              <Input
                aria-label="Until"
                type="datetime-local"
                disabled={ro}
                aria-invalid={badWindow}
                value={toLocal(a.enabled_end)}
                onChange={(e) => set({ enabled_end: fromLocal(e.target.value) })}
              />
            </Row>
            <Row label="People can dismiss it">
              <Switch
                label="People can dismiss it"
                checked={a.dismissible}
                disabled={ro}
                onChange={(dismissible) => set({ dismissible })}
              />
            </Row>
            <Row
              label="Dismissible until"
              hint="Empty: always. After it, it can’t be closed and shows again to people who closed it."
            >
              <Input
                aria-label="Dismissible until"
                type="datetime-local"
                disabled={ro || !a.dismissible}
                value={toLocal(a.dismissible_end)}
                onChange={(e) => set({ dismissible_end: fromLocal(e.target.value) })}
              />
            </Row>
            <Row label="Shows to" hint={targeted ? 'People whose servers are on any of these.' : undefined}>
              <span>{scope(a)}</span>
              {ro ? null : (
                <Button variant="outline" size="sm" onClick={() => setAud(true)}>
                  Choose…
                </Button>
              )}
            </Row>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Translations</h3>
                <small>People whose panel is in that language see these instead.</small>
              </div>
            </div>
            <Translations
              title={a.title_translations}
              content={a.content_translations}
              ro={ro}
              onChange={(title_translations, content_translations) =>
                set({ title_translations, content_translations })
              }
            />
          </div>
          <AudienceDialog
            key={String(aud)}
            open={aud}
            value={{
              locations: a.locations as string[],
              nodes: a.nodes as string[],
              backup_configurations: a.backup_configurations as string[],
              eggs: a.eggs as string[],
            }}
            onOpenChange={setAud}
            onApply={(x) => set(x)}
          />
          {!isNew && canAdmin('announcements.delete') ? (
            <div className="danger">
              <div className="dh">
                <Icon name="shield" size={16} />
                Danger zone
              </div>
              <div className="arow">
                <div className="grow">
                  <b>Delete announcement</b>
                  <small>Turning it off keeps it for later.</small>
                </div>
                <Button variant="danger-outline" size="sm" onClick={() => setDel(true)}>
                  Delete…
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {isNew || changed.length ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            {isNew
              ? 'Not published yet'
              : `Unsaved changes · ${changed.length} ${changed.length === 1 ? 'field' : 'fields'}`}
          </span>
          {isNew ? (
            <Link className="pbtn gh" to="/manage/announcements">
              Cancel
            </Link>
          ) : (
            <Button variant="ghost" onClick={() => setA(saved)} disabled={busy}>
              Discard
            </Button>
          )}
          <Button
            variant="primary"
            busy={busy}
            disabled={ro || !a.title.trim() || badWindow}
            onClick={() => void save()}
          >
            {isNew ? 'Publish' : 'Save'}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        tone="bad"
        icon="trash"
        title="Delete this announcement?"
        description="It disappears for everyone. This can’t be undone."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

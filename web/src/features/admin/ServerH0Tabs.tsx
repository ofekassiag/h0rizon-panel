// Admin › Server › the H0rizon side and the "More" items of AdminServerDetail: Instances, Content, Players, Egg and
// Activity. Each shows what the admin needs at a glance and opens the panel's own page for the rest (an admin can
// open every server). Sources:
//  - Instances: the `.h0/` markers and `instances/*/` metadata through the files API (features/instances/api.ts).
//  - Content: the extension's GET /api/client/servers/{server}/h0rizon/market/installed (features/content/api.ts).
//  - Players: the extension's Server List Ping (/h0rizon/minecraft/status).
//  - Egg: GET/PUT /api/admin/servers/{server}/variables [Verified: openapi 1.2.9]; secret values are write-only.
//  - Activity: GET /api/client/servers/{server}/activity, as the panel's own Activity page.
//  - Preset: the extension's GET /api/client/servers/{server}/h0rizon/market/presets/applied?target (the record the
//    preset runner leaves in the instance, with each file's drift: unchanged, edited or missing since it was applied).

import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { appliedPreset } from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, Input, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useMinecraftStatus } from '@/api/h0rizon';
import { ActivityLog, type ActivityPage as Page } from '@/features/activity/ActivityLog';
import { useInstalled } from '@/features/content/api';
import { useInstances } from '@/features/instances/api';
import { onH0 } from './move';

type Sub = '/servers/$id/instances' | '/servers/$id/content' | '/servers/$id/players';

function Head({ title, sub, to, id }: { title: string; sub: string; to?: Sub; id: string }) {
  return (
    <div className="acard-h">
      <div className="grow">
        <h3>{title}</h3>
        <small>{sub}</small>
      </div>
      {to ? (
        <Link className="pbtn ol btn-sm" to={to} params={{ id }}>
          <Icon name="out" size={13} />
          Open in panel
        </Link>
      ) : null}
    </div>
  );
}

export function ServerInstances({ s }: { s: AdminServer }) {
  const q = useInstances(s.uuid_short, true, false);
  const d = q.data;
  return (
    <div className="acard">
      <Head
        title="Instances"
        sub="Separate worlds and versions on this one server."
        to="/servers/$id/instances"
        id={s.uuid_short}
      />
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : q.isError || !d ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Instances aren’t available</b>
          {(q.error as Error | null)?.message ?? 'The server’s files can’t be read right now.'}
        </div>
      ) : d.items.length ? (
        d.items.map((i) => (
          <div className="frow" key={i.slug}>
            <div className="fl2">
              <b>
                {i.meta?.name ?? i.slug}
                {d.active === i.slug ? (
                  <span className="atag" style={{ marginInlineStart: 8 }}>
                    Active
                  </span>
                ) : d.queued === i.slug ? (
                  <span className="atag ol" style={{ marginInlineStart: 8 }}>
                    Next restart
                  </span>
                ) : null}
              </b>
              <small>
                {i.meta ? `${i.meta.software} ${i.meta.version}` : 'No details'}
                {i.meta?.activated ? ` · last active ${ago(i.meta.activated)}` : ''}
              </small>
            </div>
            <div className="ctl mono mute" style={{ fontSize: 12 }}>
              {i.slug}
            </div>
          </div>
        ))
      ) : (
        <EmptyState icon="layers" title="One world">
          This server runs a single setup without instances.
        </EmptyState>
      )}
    </div>
  );
}

export function ServerContent({ s }: { s: AdminServer }) {
  const q = useInstalled(s.uuid_short, null, true);
  const items = q.data?.items ?? [];
  const updates = items.filter((i) => i.update).length;
  const size = items.reduce((n, i) => n + i.size, 0);
  return (
    <div className="acard">
      <Head
        title="Content"
        sub={
          q.data
            ? `${items.length} installed from the marketplace · ${bytes(size, 1)}${updates ? ` · ${updates} with updates` : ''}`
            : 'Plugins, mods and datapacks installed through the marketplace.'
        }
        to="/servers/$id/content"
        id={s.uuid_short}
      />
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : q.isError ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Content isn’t available</b>
          {(q.error as Error).message}
        </div>
      ) : items.length ? (
        items.slice(0, 50).map((i) => (
          <div className="frow" key={i.path}>
            <div className="fl2">
              <b>{i.title || i.path.split('/').pop()}</b>
              <small>
                {i.category} · {i.provider} · {i.version_number}
                {i.update && i.latest_version_number ? ` → ${i.latest_version_number} available` : ''}
              </small>
            </div>
            <div className="ctl mute">{bytes(i.size, 1)}</div>
          </div>
        ))
      ) : (
        <EmptyState icon="box" title="Nothing from the marketplace">
          {q.data?.unknown.length
            ? `${q.data.unknown.length} files were added by hand.`
            : 'No plugins or mods yet.'}
        </EmptyState>
      )}
    </div>
  );
}

export function ServerPlayers({ s }: { s: AdminServer }) {
  const q = useMinecraftStatus(s.uuid_short, true);
  const st = q.data;
  return (
    <div className="acard">
      <Head
        title="Players"
        sub="Who is online now, from the game’s own status."
        to="/servers/$id/players"
        id={s.uuid_short}
      />
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : !st ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Player status isn’t available</b>
          The H0rizon extension didn’t answer.
        </div>
      ) : !st.reachable ? (
        <EmptyState icon="users" title="The game isn’t answering">
          {st.error || 'It may be stopped or still starting.'}
        </EmptyState>
      ) : (
        <>
          <div className="frow">
            <div className="fl2">
              <b>
                {st.players_online ?? 0} of {st.players_max ?? '?'} online
              </b>
              <small>
                {st.version ?? ''}
                {st.latency_ms != null ? ` · ${st.latency_ms} ms` : ''}
              </small>
            </div>
          </div>
          {st.sample.map((p) => (
            <div className="frow" key={p.id}>
              <div className="fl2">
                <b>{p.name}</b>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

interface Variable {
  name: string;
  description?: string | null;
  env_variable: string;
  default_value?: string | null;
  value?: string | null;
  is_editable: boolean;
  is_secret: boolean;
  rules: string[];
}

export function ServerEgg({ s }: { s: AdminServer }) {
  const qc = useQueryClient();
  const key = ['admin', 'server', s.uuid, 'variables'];
  const ro = !canAdmin('servers.update');
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/servers/{server}/variables', { params: { path: { server: s.uuid } } } as never),
      ).then((d) => (d as unknown as { variables: Variable[] }).variables),
  });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const changed = Object.keys(draft).length;
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PUT('/api/admin/servers/{server}/variables', {
          params: { path: { server: s.uuid } },
          body: {
            variables: Object.entries(draft).map(([env_variable, value]) => ({ env_variable, value })),
          },
        } as never),
      );
      toast({
        title: 'Variables saved',
        description: 'They apply the next time the server starts.',
        tone: 'ok',
      });
      setDraft({});
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t save the variables', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>{s.egg.name}</h3>
            <small>
              The egg’s variables for this server. Admins can change every one, even ones owners can’t.
            </small>
          </div>
          <Link className="pbtn ol btn-sm" to="/manage/eggs">
            Nests & eggs
          </Link>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow" style={{ padding: 16 }}>
            <b>Variables aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((v) => (
            <div className="frow" key={v.env_variable}>
              <div className="fl2">
                <b>{v.name}</b>
                <small>
                  <span className="mono">{v.env_variable}</span>
                  {v.is_editable ? '' : ' · owners can’t change it'}
                  {v.description ? ` · ${v.description}` : ''}
                </small>
              </div>
              <div className="ctl">
                <Input
                  aria-label={v.name}
                  mono
                  disabled={ro}
                  type={v.is_secret ? 'password' : 'text'}
                  autoComplete="off"
                  placeholder={v.is_secret ? 'Set · type to replace' : (v.default_value ?? '')}
                  value={
                    v.env_variable in draft
                      ? (draft[v.env_variable] ?? '')
                      : v.is_secret
                        ? ''
                        : (v.value ?? '')
                  }
                  onChange={(e) => {
                    const n = { ...draft };
                    if (!v.is_secret && e.target.value === (v.value ?? '')) delete n[v.env_variable];
                    else n[v.env_variable] = e.target.value;
                    setDraft(n);
                  }}
                />
              </div>
            </div>
          ))
        ) : (
          <EmptyState icon="spark" title="This egg has no variables" />
        )}
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed} {changed === 1 ? 'field' : 'fields'}
          </span>
          <Button variant="ghost" onClick={() => setDraft({})} disabled={busy}>
            Discard
          </Button>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function ServerActivity({ s }: { s: AdminServer }) {
  return (
    <ActivityLog
      people
      fileName={`${s.name}-activity`}
      queryKey={['admin', 'server', s.uuid, 'activity']}
      fetch={(query) =>
        unwrap(
          api.GET('/api/client/servers/{server}/activity', {
            params: { path: { server: s.uuid }, query },
          } as never),
        ).then((d) => (d as { activities: Page }).activities)
      }
    />
  );
}

const DRIFT = { unchanged: 'Unchanged', edited: 'Edited', missing: 'Missing' } as const;

export function ServerPreset({ s }: { s: AdminServer }) {
  const multi = onH0(s);
  const inst = useInstances(s.uuid_short, multi, false);
  const [target, setTarget] = useState<string | null>(null);
  const t = target ?? inst.data?.active ?? null;
  const q = useQuery({
    queryKey: ['admin', 'server', s.uuid, 'preset', t],
    queryFn: () => appliedPreset(s.uuid_short, t),
    enabled: !multi || !inst.isPending,
    retry: false,
  });
  const a = q.data ?? null;
  const changed = a ? a.drift.filter((d) => d.state !== 'unchanged').length : 0;
  const opts = inst.data?.items ?? [];
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Preset</h3>
          <small>What a marketplace preset set up here, and which of its files changed since.</small>
        </div>
        {opts.length > 1 ? (
          <Select
            inline
            label="Instance"
            value={t ?? ''}
            onChange={(v) => setTarget(v)}
            options={opts.map((i) => ({ value: i.slug, label: i.meta?.name ?? i.slug }))}
          />
        ) : null}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : q.isError ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>The preset record isn’t available</b>
          {(q.error as Error).message}
        </div>
      ) : !a ? (
        <EmptyState icon="spark" title="No preset applied">
          {opts.length > 1
            ? 'This instance wasn’t set up from a preset.'
            : 'This server wasn’t set up from a preset.'}
        </EmptyState>
      ) : (
        <>
          <div className="arow">
            <div className="grow">
              <b>
                Preset · {a.preset_name} {a.version}
              </b>
              <small>
                {changed
                  ? `${changed} ${changed === 1 ? 'file' : 'files'} changed since it was applied`
                  : 'No files changed since it was applied'}
                {a.applied_at ? ` · applied ${ago(a.applied_at)}` : ''}
              </small>
            </div>
            {a.update ? <span className="atag">Update · {a.latest_version}</span> : null}
            {changed ? <span className="atag ol">Preset drift</span> : null}
          </div>
          {a.drift.map((d) => (
            <div className="frow" key={d.path}>
              <div className="fl2">
                <b className="mono" style={{ fontSize: 12.5 }}>
                  {d.path}
                </b>
              </div>
              <div className="ctl">
                <span className={d.state === 'unchanged' ? 'atag ol' : 'atag'}>{DRIFT[d.state]}</span>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

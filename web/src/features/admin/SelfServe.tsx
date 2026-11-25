// Admin › H0rizon › Self-serve (AdminSettings T3 per REBUILD_PLAN §2.4): the extension's self-serve config — on/off,
// the node and egg new servers use, their limits and port range — with a `.savebar`, and per-person quotas.
// Extension routes [Verified: extension src/routes/admin.rs, src/selfserve.rs]: GET/PUT /api/admin/h0rizon/selfserve
// {config} (PUT needs servers.create; validated like the DB checks), GET /api/admin/h0rizon/quotas,
// PUT /api/admin/h0rizon/quotas/{user} {max_servers 0–100, 0 removes}.

import { api, unwrap } from '@h0/core/api/client';
import type { AdminUser } from '@h0/core/api/types';
import { isH0Egg } from '@h0/core/minecraft/gameRoot';
import { canAdmin } from '@h0/core/permissions';
import { Button, EmptyState, Icon, Input, Select, Skeleton, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { h0json, useEggNames, useNodesLive } from './api';

export interface SelfServeConfig {
  enabled: boolean;
  node_uuid: string | null;
  egg_uuid: string | null;
  memory_mb: number;
  disk_mb: number;
  cpu_percent: number;
  port_start: number;
  port_end: number;
  backups: number;
  schedules: number;
}
interface Quota {
  user_uuid: string;
  username: string;
  max_servers: number;
  used: number;
}
const KEY = ['admin', 'selfserve'] as const;

/** Mirrors the extension's `Config::validate` so the admin sees the problem before saving. */
export function checkConfig(c: SelfServeConfig): string | null {
  if (c.memory_mb < 256 || c.memory_mb > 1_048_576) return 'Memory must be between 256 MB and 1 TB.';
  if (c.disk_mb < 1024 || c.disk_mb > 104_857_600) return 'Disk must be between 1 GB and 100 TB.';
  if (c.cpu_percent < 0 || c.cpu_percent > 10_000) return 'CPU must be between 0 (no limit) and 10000 %.';
  if (c.port_start < 1024 || c.port_end > 65_535 || c.port_start > 65_535 || c.port_end < 1024)
    return 'Ports must be between 1024 and 65535.';
  if (c.port_end < c.port_start) return 'The port range ends before it starts.';
  if (c.backups > 100 || c.schedules > 100) return 'Backups and schedules go up to 100.';
  if (c.enabled && (!c.node_uuid || !c.egg_uuid)) return 'Pick a node and an egg before switching it on.';
  return null;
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

function Num({
  label,
  unit,
  value,
  onChange,
  ro,
}: {
  label: string;
  unit?: string;
  value: number;
  onChange: (v: number) => void;
  ro: boolean;
}) {
  return (
    <div className="ig2" style={{ flex: '0 0 160px' }}>
      <input
        aria-label={label}
        inputMode="numeric"
        disabled={ro}
        value={String(value)}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '') || 0))}
      />
      {unit ? <span>{unit}</span> : null}
    </div>
  );
}

export function SelfServe() {
  const q = useQuery({
    queryKey: KEY,
    queryFn: () =>
      h0json<{ config: SelfServeConfig }>('GET', '/api/admin/h0rizon/selfserve').then((d) => d.config),
    retry: false,
  });
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>H0rizon</span>
        <Icon name="chevr" size={14} />
        <span>Self-serve</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>Self-serve</h2>
          <p>Let people with a quota create their own servers, on the node and egg you choose.</p>
        </div>
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={320} />
      ) : q.isError ? (
        <EmptyState icon="lock" title="Self-serve isn’t available">
          It needs the H0rizon extension. {(q.error as Error).message}
        </EmptyState>
      ) : (
        <Editor key={JSON.stringify(q.data)} saved={q.data} />
      )}
    </div>
  );
}

function Editor({ saved }: { saved: SelfServeConfig }) {
  const qc = useQueryClient();
  const ro = !canAdmin('servers.create');
  const [c, setC] = useState(saved);
  const [busy, setBusy] = useState(false);
  const nodes = useNodesLive().data ?? [];
  const eggs = useEggNames().data?.eggs ?? [];
  const set = (p: Partial<SelfServeConfig>) => setC({ ...c, ...p });
  // every Minecraft server uses the H0rizon egg (owner, 2026-11-18; plan §1.2): preselected when none is set
  const h0 = eggs.find(isH0Egg);
  useEffect(() => {
    if (!ro && h0 && !c.egg_uuid) setC((x) => (x.egg_uuid ? x : { ...x, egg_uuid: h0.uuid }));
  }, [ro, h0, c.egg_uuid]);
  const changed = (Object.keys(c) as (keyof SelfServeConfig)[]).filter((k) => c[k] !== saved[k]).length;
  const problem = checkConfig(c);
  const save = async () => {
    setBusy(true);
    try {
      await h0json('PUT', '/api/admin/h0rizon/selfserve', c);
      toast({ title: 'Self-serve saved', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>New servers</h3>
                <small>What a self-served server gets. Changes apply to the next one made.</small>
              </div>
            </div>
            <Row label="Self-serve" hint="Off: nobody can create servers themselves, whatever their quota.">
              <Switch
                label="Self-serve"
                checked={c.enabled}
                disabled={ro}
                onChange={(enabled) => set({ enabled })}
              />
            </Row>
            <Row label="Node">
              <Select
                label="Node"
                disabled={ro}
                value={c.node_uuid ?? ''}
                onChange={(v) => set({ node_uuid: v || null })}
                placeholder="Choose a node"
                options={nodes.map((n) => ({
                  value: n.node.uuid,
                  label: n.node.name,
                  aside: n.node.maintenance_enabled
                    ? 'maintenance'
                    : n.stats
                      ? n.node.location.name
                      : 'not answering',
                }))}
              />
            </Row>
            <Row
              label="Egg"
              hint={
                !c.egg_uuid || c.egg_uuid === h0?.uuid
                  ? 'The H0rizon egg: people pick any Minecraft software when they make a server.'
                  : 'Not the H0rizon egg: people can’t pick their software, and Minecraft servers should use H0rizon.'
              }
            >
              <Select
                label="Egg"
                disabled={ro}
                value={c.egg_uuid ?? ''}
                onChange={(v) => set({ egg_uuid: v || null })}
                placeholder="Choose an egg"
                options={eggs.map((e) => ({ value: e.uuid, label: e.name }))}
              />
            </Row>
            <Row label="Memory">
              <Num
                label="Memory"
                unit="MB"
                ro={ro}
                value={c.memory_mb}
                onChange={(memory_mb) => set({ memory_mb })}
              />
            </Row>
            <Row label="Disk">
              <Num
                label="Disk"
                unit="MB"
                ro={ro}
                value={c.disk_mb}
                onChange={(disk_mb) => set({ disk_mb })}
              />
            </Row>
            <Row label="CPU" hint="100 % is one thread; 0 is no limit.">
              <Num
                label="CPU"
                unit="%"
                ro={ro}
                value={c.cpu_percent}
                onChange={(cpu_percent) => set({ cpu_percent })}
              />
            </Row>
            <Row label="Ports" hint="A free port in this range on the node becomes the server’s address.">
              <Num
                label="First port"
                ro={ro}
                value={c.port_start}
                onChange={(port_start) => set({ port_start })}
              />
              <Num label="Last port" ro={ro} value={c.port_end} onChange={(port_end) => set({ port_end })} />
            </Row>
            <Row label="Backups and schedules">
              <Num
                label="Backups"
                unit="backups"
                ro={ro}
                value={c.backups}
                onChange={(backups) => set({ backups })}
              />
              <Num
                label="Schedules"
                unit="schedules"
                ro={ro}
                value={c.schedules}
                onChange={(schedules) => set({ schedules })}
              />
            </Row>
          </div>
          <Quotas />
        </div>
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            {problem ?? `Unsaved changes · ${changed} ${changed === 1 ? 'field' : 'fields'}`}
          </span>
          <Button variant="ghost" onClick={() => setC(saved)} disabled={busy}>
            Discard
          </Button>
          <Button variant="primary" busy={busy} disabled={!!problem} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

function Quotas() {
  const qc = useQueryClient();
  const key = ['admin', 'quotas'];
  const ro = !canAdmin('users.update');
  const q = useQuery({
    queryKey: key,
    queryFn: () => h0json<{ quotas: Quota[] }>('GET', '/api/admin/h0rizon/quotas').then((d) => d.quotas),
    retry: false,
  });
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const users = useQuery({
    queryKey: ['admin', 'users', 'search', find],
    enabled: find.trim().length > 1,
    queryFn: () =>
      unwrap(api.GET('/api/admin/users', { params: { query: { page: 1, per_page: 5, search: find } } })).then(
        (d) => d.users.data as AdminUser[],
      ),
  });
  const setQuota = async (user: string, name: string, max: number) => {
    setBusy(user);
    try {
      await h0json('PUT', `/api/admin/h0rizon/quotas/${encodeURIComponent(user)}`, { max_servers: max });
      toast({
        title: max
          ? `${name} may have ${max} ${max === 1 ? 'server' : 'servers'}`
          : `${name}’s quota removed`,
        tone: 'ok',
      });
      setFind('');
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t change the quota', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const have = new Set((q.data ?? []).map((x) => x.user_uuid));
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Quotas</h3>
          <small>
            How many servers each person may create themselves. Admins create as many as they like.
          </small>
        </div>
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={80} />
      ) : (q.data ?? []).length ? (
        (q.data ?? []).map((x) => (
          <Row key={x.user_uuid} label={x.username} hint={`${x.used} made`}>
            <div className="ig2" style={{ flex: '0 0 160px' }}>
              <input
                aria-label={`Quota for ${x.username}`}
                inputMode="numeric"
                disabled={ro || busy === x.user_uuid}
                defaultValue={String(x.max_servers)}
                onBlur={(e) => {
                  const v = Math.min(100, Number(e.target.value.replace(/\D/g, '') || 0));
                  if (v !== x.max_servers) void setQuota(x.user_uuid, x.username, v);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <span>servers</span>
            </div>
            {ro ? null : (
              <Button variant="ghost" size="sm" onClick={() => void setQuota(x.user_uuid, x.username, 0)}>
                Remove
              </Button>
            )}
          </Row>
        ))
      ) : (
        <div className="frow">
          <span className="mute">Nobody has a quota yet.</span>
        </div>
      )}
      {ro ? null : (
        <Row label="Give someone a quota" hint="They start with 1 server; change it above.">
          <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 0 }}>
            <Input
              aria-label="Find a person"
              placeholder="Username or email"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
            {(users.data ?? [])
              .filter((u) => !have.has(u.uuid))
              .map((u) => (
                <button
                  key={u.uuid}
                  type="button"
                  className="pbtn ol btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => void setQuota(u.uuid, u.username, 1)}
                >
                  <Icon name="plus" size={13} />
                  {u.username} · {u.email}
                </button>
              ))}
          </div>
        </Row>
      )}
      <div className="frow">
        <small className="mute">
          People see “New server” on Home once self-serve is on and they have a quota.
        </small>
      </div>
    </div>
  );
}

/** Settings › Player history (extension, ADR 0008): the once-a-minute player-count recorder. */
export function PlayerHistoryCard() {
  const qc = useQueryClient();
  const ro = !canAdmin('servers.update');
  const q = useQuery({
    queryKey: ['admin', 'player-history'],
    queryFn: () => h0json<{ enabled: boolean }>('GET', '/api/admin/h0rizon/player-history'),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Player history</h3>
          <small>Powers the players charts on Home, a server’s overview and the admin overview.</small>
        </div>
      </div>
      <Row
        label="Record player counts"
        hint="The panel asks each running Minecraft server once a minute how many people are online."
      >
        {q.isError ? (
          <span className="mute">Needs the H0rizon extension</span>
        ) : (
          <Switch
            label="Record player counts"
            checked={!!q.data?.enabled}
            disabled={ro || busy || !q.data}
            onChange={async (enabled) => {
              setBusy(true);
              try {
                await h0json('PUT', '/api/admin/h0rizon/player-history', { enabled });
                toast({
                  title: enabled ? 'Recording player counts' : 'Player counts no longer recorded',
                  tone: 'ok',
                });
                await qc.invalidateQueries({ queryKey: ['admin', 'player-history'] });
              } catch (e) {
                toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </Row>
    </div>
  );
}

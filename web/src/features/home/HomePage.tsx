// Home (design system HomeOverview, M1 scope): greeting and meta, stat tiles across servers, "Your servers" with
// All/Running/Stopped tabs and server cards (status, CPU/memory/disk meters, copy address, Start/Stop).
// Later milestones add players, the usage chart, updates, picks and the side column (REBUILD_PLAN §2.2).

import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, PowerState, ResourceUsage } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { can } from '@h0/core/permissions';
import { describeStatus, lockReason } from '@h0/core/status';
import { Button, Chip, ConfirmDialog, EmptyState, IconButton, Skeleton, Switch, Tile, toast } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { qk, useAccount, usePower, useServers } from '@/api/queries';
import { classicUrl } from '@/app/handoff';

type Filter = 'all' | 'running' | 'stopped';

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function address(s: ApiServer): string | null {
  const a = s.allocation;
  if (!a) return null;
  return `${a.ip_alias || a.ip}:${a.port}`;
}

function Meter({ label, value, of, text }: { label: string; value: number; of: number; text: string }) {
  const pct = of > 0 ? Math.min(100, (value / of) * 100) : 0;
  return (
    <div>
      <small>
        {label}
        <em>{text}</em>
      </small>
      <span className="mtr2" role="img" aria-label={`${label} ${text}`}>
        <i className={pct > 90 ? 'wn' : undefined} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function ServerCard({ s, r }: { s: ApiServer; r: ResourceUsage | undefined }) {
  const power = usePower(s.uuid_short);
  const [confirmStop, setConfirmStop] = useState(false);
  const state = (r?.state ?? null) as PowerState | null;
  const status = describeStatus(s, state);
  const locked = s.is_suspended || lockReason(s) !== null;
  const running = state === 'running' || state === 'starting';
  const addr = address(s);
  const memLimit = s.limits.memory * 1024 * 1024; // MiB → bytes; 0 = unlimited
  const diskLimit = s.limits.disk * 1024 * 1024;
  const run = (action: 'start' | 'stop') =>
    power.mutate(action, {
      onSuccess: () =>
        toast({ title: action === 'start' ? `Starting ${s.name}` : `Stopping ${s.name}`, tone: 'ok' }),
      onError: (e) => toast({ title: `Couldn’t ${action} ${s.name}`, description: e.message, tone: 'error' }),
    });
  return (
    <article className={`hsc${running ? '' : ' off'}`}>
      <div className="hsc-h">
        <Tile name={s.name} hue={hue(s.name)} />
        <div className="grow">
          <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-cardlink">
            <b>{s.name}</b>
          </Link>
          <small>
            {s.egg?.name ?? 'Server'} · {s.node_name}
          </small>
        </div>
        <Chip tone={status.tone}>{status.label}</Chip>
      </div>
      <div className="hsc-m">
        <Meter
          label="CPU"
          value={r?.cpu_absolute ?? 0}
          of={s.limits.cpu || 100}
          text={r ? `${Math.round(r.cpu_absolute)} %` : '–'}
        />
        <Meter
          label="Memory"
          value={r?.memory_bytes ?? 0}
          of={memLimit || r?.memory_limit_bytes || 1}
          text={r ? `${bytes(r.memory_bytes)}${memLimit ? ` / ${bytes(memLimit)}` : ''}` : '–'}
        />
        <Meter
          label="Disk"
          value={r?.disk_bytes ?? 0}
          of={diskLimit || 1}
          text={r ? `${bytes(r.disk_bytes)}${diskLimit ? ` / ${bytes(diskLimit)}` : ''}` : '–'}
        />
      </div>
      <div className="hsc-f">
        <span className="cap">{addr ?? 'No address'}</span>
        <span className="grow" />
        {addr ? (
          <IconButton
            icon="copy"
            label={`Copy ${s.name} address`}
            onClick={() =>
              navigator.clipboard
                ?.writeText(addr)
                .then(() => toast({ title: 'Address copied', tone: 'ok' }))
                .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }))
            }
          />
        ) : null}
        {locked ? null : running ? (
          can(s, 'control.stop') ? (
            <Button busy={power.isPending} onClick={() => setConfirmStop(true)} icon="stop">
              Stop
            </Button>
          ) : null
        ) : can(s, 'control.start') ? (
          <Button variant="accent" icon="play" busy={power.isPending} onClick={() => run('start')}>
            Start
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirmStop}
        onOpenChange={setConfirmStop}
        tone="warn"
        icon="stop"
        title={`Stop ${s.name}?`}
        description="Players are disconnected. The world is saved first."
        confirmLabel="Stop server"
        onConfirm={() => {
          setConfirmStop(false);
          run('stop');
        }}
      />
    </article>
  );
}

function sum(list: (ResourceUsage | undefined)[], k: 'memory_bytes' | 'disk_bytes') {
  return list.reduce((a, r) => a + (r?.[k] ?? 0), 0);
}

export function HomePage() {
  const account = useAccount();
  const [other, setOther] = useState(false);
  const servers = useServers('', other);
  const [filter, setFilter] = useState<Filter>('all');
  const list = servers.data ?? [];
  const res = useQueries({
    queries: list.map((s) => ({
      queryKey: qk.resources(s.uuid_short),
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/resources', { params: { path: { server: s.uuid_short } } }),
        ).then((d) => d.resources as ResourceUsage),
      refetchInterval: 10_000,
      refetchIntervalInBackground: false,
      retry: 1,
      enabled: !s.is_suspended,
    })),
  });
  const byId = new Map(list.map((s, i) => [s.uuid, res[i]?.data]));
  const isOn = (s: ApiServer) => {
    const st = byId.get(s.uuid)?.state;
    return st === 'running' || st === 'starting';
  };
  const online = list.filter(isOn).length;
  const shown = list.filter((s) => (filter === 'all' ? true : filter === 'running' ? isOn(s) : !isOn(s)));
  const all = list.map((s) => byId.get(s.uuid));
  const memLimit = list.reduce((a, s) => a + s.limits.memory * 1024 * 1024, 0);
  const diskLimit = list.reduce((a, s) => a + s.limits.disk * 1024 * 1024, 0);
  const name = account.data?.name_first || account.data?.username || '';
  const admin = account.data?.admin ?? false;

  return (
    <div className="hm">
      <div className="hm-h">
        <div className="grow">
          <h1 className="h0-h2">
            {greeting()}
            {name ? `, ${name}` : ''}
          </h1>
          <div className="meta">
            <span className={`dot${online ? ' running' : ''}`} aria-hidden="true" />
            {online} of {list.length} servers online
          </div>
        </div>
        {admin ? (
          <a className="pbtn wh" href={classicUrl('admin')}>
            New server
          </a>
        ) : null}
      </div>

      <div className="tiles4">
        <div className="st2 pad">
          <div className="top2">
            Servers online<span>{list.length ? `${online} / ${list.length}` : '–'}</span>
          </div>
          <b>
            {online}
            <small>of {list.length} servers</small>
          </b>
        </div>
        <div className="st2 pad">
          <div className="top2">Memory</div>
          <b>
            {bytes(sum(all, 'memory_bytes'))}
            <small>{memLimit ? `of ${bytes(memLimit)}` : 'no limit'}</small>
          </b>
          <div className="bar">
            <i
              style={{
                width: `${memLimit ? Math.min(100, (sum(all, 'memory_bytes') / memLimit) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
        <div className="st2 pad">
          <div className="top2">Disk</div>
          <b>
            {bytes(sum(all, 'disk_bytes'))}
            <small>{diskLimit ? `of ${bytes(diskLimit)}` : 'no limit'}</small>
          </b>
          <div className="bar">
            <i
              style={{
                width: `${diskLimit ? Math.min(100, (sum(all, 'disk_bytes') / diskLimit) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
        <div className="st2 pad">
          <div className="top2">Nodes</div>
          <b>
            {new Set(list.map((s) => s.node_uuid)).size}
            <small>in use</small>
          </b>
        </div>
      </div>

      <div className="hm-sec">
        <h2 className="h0-h3">Your servers</h2>
        <div className="tabs" role="radiogroup" aria-label="Filter servers">
          {(
            [
              ['all', 'All', list.length],
              ['running', 'Running', online],
              ['stopped', 'Stopped', list.length - online],
            ] as const
          ).map(([v, label, n]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={filter === v}
              className={`tab${filter === v ? ' on' : ''}`}
              onClick={() => setFilter(v)}
            >
              {label} <small>{n}</small>
            </button>
          ))}
        </div>
        <span className="grow" />
        {admin ? (
          <div className="h0-inline">
            <Switch checked={other} onChange={setOther} label="Show other users’ servers" />
            <span className="mute">Other users’ servers</span>
          </div>
        ) : null}
      </div>

      {servers.isPending ? (
        <div className="hm-srv" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="hsc">
              <Skeleton w="60%" h={16} />
              <Skeleton w="100%" h={40} />
            </div>
          ))}
        </div>
      ) : servers.isError ? (
        <EmptyState
          icon="x"
          title="Couldn’t load your servers"
          actions={
            <Button variant="primary" onClick={() => servers.refetch()}>
              Try again
            </Button>
          }
        >
          {servers.error.message}
        </EmptyState>
      ) : list.length === 0 ? (
        <EmptyState icon="box" accent title="No servers yet">
          {admin
            ? 'Create one in the admin area. It shows up here right away.'
            : 'Ask an administrator to give you a server, or to add you to one.'}
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState
          icon="search"
          small
          title={filter === 'running' ? 'No servers running' : 'Every server is running'}
        />
      ) : (
        <div className="hm-srv">
          {shown.map((s) => (
            <ServerCard key={s.uuid} s={s} r={byId.get(s.uuid)} />
          ))}
        </div>
      )}
    </div>
  );
}

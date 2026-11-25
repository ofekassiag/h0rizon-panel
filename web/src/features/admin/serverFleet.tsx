// Admin › All servers: the data and actions behind the list (ServerList.tsx). Rows join each server with its live
// power state and memory from every node; the actions are the row menu, bulk power and the dialogs they open
// (create, transfer, move to H0rizon, confirm), all on the same Calagopus endpoints as the server page.

import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ConfirmDialog, type MenuEntry, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ServerIcon } from '@/shell/ServerIcon';
import { useAdminServers, useNodesLive } from './api';
import { CreateWizard } from './create/CreateWizard';
import { MoveDialog } from './MoveToH0rizon';
import { cannotMove } from './move';
import { adminState } from './Overview';
import { TransferDialog } from './Transfer';
import { runInTray } from './Tray';

export type Power = 'start' | 'stop' | 'restart' | 'kill';

/** Power for several servers: one call per node (Calagopus takes a node's servers together). */
export function power(list: AdminServer[], action: Power) {
  const byNode = new Map<string, string[]>();
  for (const s of list) byNode.set(s.node.uuid, [...(byNode.get(s.node.uuid) ?? []), s.uuid]);
  return Promise.all(
    [...byNode].map(([node, servers]) =>
      unwrap(
        api.POST('/api/admin/nodes/{node}/servers/power', {
          params: { path: { node } },
          body: { servers: { type: 'uuids', uuids: servers }, action },
        }),
      ),
    ),
  );
}
export const setSuspended = (s: AdminServer, suspended: boolean) =>
  unwrap(
    api.PATCH('/api/admin/servers/{server}', {
      params: { path: { server: s.uuid } },
      body: { suspended } as never,
    }),
  );
export const deleteServer = (s: AdminServer) =>
  unwrap(
    api.DELETE('/api/admin/servers/{server}', {
      params: { path: { server: s.uuid } },
      body: { force: false, delete_backups: false } as never,
    }),
  );

export { ini } from '../../shell/initials';

/** Conditions that need an admin: they lead the page ("Needs you") and count apart in the health bar. */
export const ATTENTION = new Set([
  'install_failed',
  'restore_failed',
  'suspended',
  'transferring',
  'installing',
]);

export interface Row {
  s: AdminServer;
  st: { key: string; label: string; dot: string };
  used?: number;
  /** memory limit in bytes, 0 = unlimited */
  limit: number;
  /** memory use in percent of the limit, capped at 100 */
  pct: number;
  live: boolean;
}

export function useFleet() {
  const q = useAdminServers();
  const nl = useNodesLive();
  const res = new Map<string, { state: string; memory_bytes: number }>();
  for (const n of nl.data ?? []) for (const [k, v] of Object.entries(n.resources)) res.set(k, v);
  const rows: Row[] = (q.data ?? []).map((s) => {
    const r = res.get(s.uuid);
    const st = adminState(s, r?.state);
    const limit = ((s.limits as { memory?: number }).memory ?? 0) * 1048576;
    const live = st.key === 'running' || st.key === 'starting';
    const used = live ? r?.memory_bytes : undefined;
    return {
      s,
      st,
      used,
      limit,
      pct: used !== undefined && limit ? Math.min(100, Math.round((used / limit) * 100)) : 0,
      live,
    };
  });
  return { q, rows };
}

export const memText = (r: Row) =>
  `${r.used !== undefined ? bytes(r.used, 0) : '—'} / ${r.limit ? bytes(r.limit, 0) : '∞'}`;
export const mtrClass = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');
export const address = (s: AdminServer) =>
  s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : '—';

export const matches = (s: AdminServer, n: string) =>
  !n ||
  [
    s.name,
    s.uuid_short,
    s.owner.username,
    s.owner.email,
    s.node.name,
    s.egg.name,
    s.allocation ? `${s.allocation.ip}:${s.allocation.port}` : '',
    s.allocation?.ip_alias ?? '',
    s.external_id ?? '',
  ]
    .join(' ')
    .toLowerCase()
    .includes(n);

type Confirm = { kind: 'delete' | 'suspend' | 'kill'; list: AdminServer[] };

/** Row menu, bulk actions and the dialogs they open. `then` runs once a confirmed action starts (clears selection). */
export function useServerActions(
  creating: boolean,
  setCreating: (o: boolean) => void,
  /** power for these servers; the Focus view passes one that also shows "Restarting…" right away */
  powerFn: (list: AdminServer[], action: Power) => Promise<unknown> = power,
) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [moving, setMoving] = useState<AdminServer[] | null>(null);
  const [toH0, setToH0] = useState<AdminServer[] | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [after, setAfter] = useState<(() => void) | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const done = () => {
    after?.();
    setAfter(null);
  };
  /** Bulk work over several servers goes through the progress tray (D8): one row per server. */
  const bulk = async (title: string, list: AdminServer[], f: (s: AdminServer) => Promise<unknown>) => {
    setConfirm(null);
    done();
    const failed = await runInTray(
      title,
      list.map((s) => ({ id: s.uuid, name: s.name, s })),
      (x) => f(x.s).then(() => undefined),
    );
    if (failed.length) toast({ title: `${failed.length} of ${list.length} didn’t work`, tone: 'error' });
    await refresh();
  };
  const run = async (label: string, f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
      toast({ title: label, tone: 'ok' });
      setConfirm(null);
      done();
      await refresh();
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const ask = (kind: Confirm['kind'], list: AdminServer[], then?: () => void) => {
    setAfter(() => then ?? null);
    setConfirm({ kind, list });
  };
  const open = (s: AdminServer) => void nav({ to: '/manage/servers/$id', params: { id: s.uuid } });
  const unsuspend = (s: AdminServer) => void run(`${s.name} unsuspended`, () => setSuspended(s, false));
  const menu = (s: AdminServer): MenuEntry[] => [
    { label: 'Open', icon: 'gauge', onSelect: () => open(s) },
    {
      label: 'Open in panel',
      icon: 'out',
      onSelect: () => void nav({ to: '/servers/$id', params: { id: s.uuid_short } }),
    },
    { kind: 'separator' },
    { kind: 'label', label: 'Power' },
    {
      label: 'Start',
      icon: 'play',
      onSelect: () => void run(`Starting ${s.name}`, () => powerFn([s], 'start')),
    },
    {
      label: 'Restart',
      icon: 'refresh',
      onSelect: () => void run(`Restarting ${s.name}`, () => powerFn([s], 'restart')),
    },
    {
      label: 'Stop',
      icon: 'stop',
      onSelect: () => void run(`Stopping ${s.name}`, () => powerFn([s], 'stop')),
    },
    { label: 'Kill', icon: 'x', onSelect: () => ask('kill', [s]) },
    ...(canAdmin('servers.update')
      ? ([
          { kind: 'separator' },
          s.is_suspended
            ? { label: 'Unsuspend', icon: 'lock', onSelect: () => unsuspend(s) }
            : { label: 'Suspend…', icon: 'lock', onSelect: () => ask('suspend', [s]) },
          { label: 'Transfer…', icon: 'arrr', onSelect: () => setMoving([s]) },
          ...(cannotMove(s)
            ? []
            : [{ label: 'Move to H0rizon…', icon: 'layers', onSelect: () => setToH0([s]) }]),
        ] as MenuEntry[])
      : []),
    ...(canAdmin('servers.delete')
      ? ([
          { kind: 'separator' },
          { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => ask('delete', [s]) },
        ] as MenuEntry[])
      : []),
  ];
  const bulkPower = (picked: AdminServer[], clear: () => void): MenuEntry[] => [
    ...(
      [
        ['Start', 'play', 'start', 'Starting'],
        ['Restart', 'refresh', 'restart', 'Restarting'],
        ['Stop', 'stop', 'stop', 'Stopping'],
      ] as const
    ).map(([label, icon, action, verb]) => ({
      label,
      icon,
      onSelect: () => {
        clear();
        void bulk(`${verb} ${picked.length} servers`, picked, (x) => powerFn([x], action));
      },
    })),
    { kind: 'separator' },
    { label: 'Kill…', icon: 'x', danger: true, onSelect: () => ask('kill', picked, clear) },
  ];
  const k = confirm?.kind;
  const dialogs = (
    <>
      {canAdmin('servers.create') ? <CreateWizard open={creating} onOpenChange={setCreating} /> : null}
      <MoveDialog
        servers={toH0 ?? []}
        open={!!toH0}
        onOpenChange={(o) => !o && setToH0(null)}
        onStarted={done}
      />
      <TransferDialog
        servers={moving ?? []}
        open={!!moving}
        onOpenChange={(o) => !o && setMoving(null)}
        onStarted={done}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone={k === 'delete' ? 'bad' : 'warn'}
        tile={
          confirm?.list.length === 1 && confirm.list[0] ? (
            <ServerIcon id={confirm.list[0].uuid} name={confirm.list[0].name} decorative />
          ) : (
            false
          )
        }
        icon={k === 'delete' ? 'trash' : k === 'kill' ? 'x' : 'lock'}
        title={
          confirm
            ? `${k === 'delete' ? 'Delete' : k === 'kill' ? 'Kill' : 'Suspend'} ${
                confirm.list.length === 1 ? confirm.list[0]?.name : `${confirm.list.length} servers`
              }?`
            : ''
        }
        description={
          k === 'delete'
            ? 'Its files are removed from the node. Backups stay. This can’t be undone.'
            : k === 'kill'
              ? 'The process ends at once, without saving the world.'
              : 'Owners and users can’t open or start it until you unsuspend it.'
        }
        typeToConfirm={
          k === 'delete' ? (confirm?.list.length === 1 ? confirm.list[0]?.name : 'delete') : undefined
        }
        confirmLabel={k === 'delete' ? 'Delete' : k === 'kill' ? 'Kill' : 'Suspend'}
        busy={busy}
        onConfirm={() => {
          if (!confirm) return;
          const l = confirm.list;
          if (l.length > 1) {
            if (k === 'delete') void bulk(`Deleting ${l.length} servers`, l, deleteServer);
            else if (k === 'kill') void bulk(`Killing ${l.length} servers`, l, (x) => powerFn([x], 'kill'));
            else void bulk(`Suspending ${l.length} servers`, l, (x) => setSuspended(x, true));
          } else if (k === 'delete')
            void run(`${l[0]?.name} deleted`, () => Promise.all(l.map(deleteServer)));
          else if (k === 'kill') void run('Killed', () => powerFn(l, 'kill'));
          else void run('Suspended', () => Promise.all(l.map((s) => setSuspended(s, true))));
        }}
      />
    </>
  );
  const POWER_VERB: Record<Power, string> = {
    start: 'Starting',
    restart: 'Restarting',
    stop: 'Stopping',
    kill: 'Killing',
  };
  /** Start, restart or stop one server with the usual toast (kill still asks first: `ask('kill', …)`). */
  const doPower = (s: AdminServer, action: Exclude<Power, 'kill'>) =>
    void run(`${POWER_VERB[action]} ${s.name}`, () => powerFn([s], action));
  return {
    menu,
    bulkPower,
    doPower,
    dialogs,
    open,
    unsuspend,
    ask,
    transfer: (l: AdminServer[], then?: () => void) => {
      setAfter(() => then ?? null);
      setMoving(l);
    },
    moveToH0: (l: AdminServer[], then?: () => void) => {
      setAfter(() => then ?? null);
      setToH0(l);
    },
  };
}

/** The one thing to do about a server that needs you (Needs you rows and the Focus sheet's fix block). */
export function fixFor(r: Row, a: Pick<ReturnType<typeof useServerActions>, 'open' | 'unsuspend'>) {
  const s = r.s;
  switch (r.st.key) {
    case 'install_failed':
      return {
        title: `${s.name} didn’t install.`,
        why: `The install script failed on ${s.node.name}.`,
        label: 'See the log',
        on: () => a.open(s),
      };
    case 'restore_failed':
      return {
        title: `${s.name}’s restore didn’t finish.`,
        why: 'A backup restore didn’t finish.',
        label: 'Open',
        on: () => a.open(s),
      };
    case 'suspended':
      return canAdmin('servers.update')
        ? {
            title: `${s.name} is suspended.`,
            why: `${s.owner.username} can’t open or start it.`,
            label: 'Unsuspend',
            on: () => a.unsuspend(s),
          }
        : {
            title: `${s.name} is suspended.`,
            why: `${s.owner.username} can’t open or start it.`,
            label: 'Open',
            on: () => a.open(s),
          };
    case 'transferring':
      return {
        title: `${s.name} is moving.`,
        why: `Moving off ${s.node.name}. It stays offline until it lands.`,
        label: 'Open',
        on: () => a.open(s),
      };
    default:
      return {
        title: `${s.name} is installing.`,
        why: `Installing on ${s.node.name}.`,
        label: 'Open',
        on: () => a.open(s),
      };
  }
}

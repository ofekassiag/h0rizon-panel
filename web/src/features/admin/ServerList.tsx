// Admin › Servers (design system AdminServerList, T1): header with the count, toolbar (search, filter chips,
// + Filter, Clear), the `.acard.atb` table (status first, name + short id, owner, node, egg, address, memory meter,
// H0rizon tags, row menu), the pager and the floating `.selpop` bulk bar. Create opens the create-server stepper
// (CreateServer.tsx). Import is shown as the preview has it but disabled: Calagopus (and its classic admin) has no
// server import.

import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Icon,
  IconButton,
  Kbd,
  Menu,
  type MenuEntry,
  Select,
  toast,
} from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { adminKey, useAdminServers, useNodesLive } from './api';
import { CreateServerDialog } from './CreateServer';
import { MoveDialog } from './MoveToH0rizon';
import { cannotMove } from './move';
import { adminState, powerMap } from './Overview';
import { TransferDialog } from './Transfer';
import { runInTray } from './Tray';

const STATES: [string, string][] = [
  ['running', 'Running'],
  ['offline', 'Offline'],
  ['starting', 'Starting'],
  ['installing', 'Installing'],
  ['install_failed', 'Install failed'],
  ['restore_failed', 'Restore failed'],
  ['suspended', 'Suspended'],
  ['transferring', 'Transferring'],
];
const ini = (n: string) =>
  n
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '?';
type Power = 'start' | 'stop' | 'restart' | 'kill';

export function power(list: AdminServer[], action: Power) {
  const byNode = new Map<string, string[]>();
  for (const s of list) byNode.set(s.node.uuid, [...(byNode.get(s.node.uuid) ?? []), s.uuid]);
  return Promise.all(
    [...byNode].map(([node, servers]) =>
      unwrap(
        api.POST('/api/admin/nodes/{node}/servers/power', {
          params: { path: { node } },
          body: { servers, action } as never,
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

export function ServerList() {
  const search = useSearch({ strict: false }) as { state?: string; create?: string };
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useAdminServers();
  const nodes = useNodesLive().data ?? [];
  const pw = powerMap(nodes);
  const mem = new Map<string, number>();
  for (const n of nodes) for (const [k, v] of Object.entries(n.resources)) mem.set(k, v.memory_bytes);
  // ?create=1 (from Home, the rail or File › New server…) opens the stepper; closing it drops the parameter
  const [creatingHere, setCreatingHere] = useState(false);
  const creating = creatingHere || search.create === '1';
  const setCreating = (o: boolean) => {
    setCreatingHere(o);
    if (!o && search.create)
      void nav({ to: '/manage/servers', search: (search.state ? { state: search.state } : {}) as never });
  };
  const [find, setFind] = useState('');
  const [fNode, setFNode] = useState<string[]>([]);
  const [fEgg, setFEgg] = useState<string[]>([]);
  const fState = search.state ? search.state.split(',') : [];
  const setState = (v: string[]) =>
    void nav({ to: '/manage/servers', search: (v.length ? { state: v.join(',') } : {}) as never });
  const [per, setPer] = useState(25);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState<AdminServer[] | null>(null);
  const [toH0, setToH0] = useState<AdminServer[] | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'suspend' | 'kill'; list: AdminServer[] } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const all = q.data ?? [];
  const n = find.trim().toLowerCase();
  const rows = all
    .map((s) => ({ s, st: adminState(s, pw.get(s.uuid)) }))
    .filter(
      ({ s, st }) =>
        (!fState.length ||
          fState.includes(st.key) ||
          (fState.includes('offline') && (st.key === 'stopping' || st.label === 'Unknown'))) &&
        (!fNode.length || fNode.includes(s.node.name)) &&
        (!fEgg.length || fEgg.includes(s.egg.name)) &&
        (!n ||
          [
            s.name,
            s.uuid_short,
            s.owner.username,
            s.owner.email,
            s.allocation ? `${s.allocation.ip}:${s.allocation.port}` : '',
            s.external_id ?? '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(n)),
    )
    .sort((a, b) => a.s.name.localeCompare(b.s.name));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const pg = Math.min(page, pages - 1);
  const slice = rows.slice(pg * per, pg * per + per);
  const picked = all.filter((s) => sel.has(s.uuid));
  // Esc clears the selection (the selection bar's Kbd hint), unless a dialog or menu is open and takes it
  useEffect(() => {
    if (!sel.size) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog],[role=menu]')) setSel(new Set());
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [sel.size]);
  const allOn = slice.length > 0 && slice.every((r) => sel.has(r.s.uuid));
  const someOn = slice.some((r) => sel.has(r.s.uuid));
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  /** Bulk work over several servers goes through the progress tray (D8): one row per server. */
  const bulk = async (title: string, list: AdminServer[], f: (s: AdminServer) => Promise<unknown>) => {
    setSel(new Set());
    setConfirm(null);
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
      setSel(new Set());
      setConfirm(null);
      await refresh();
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const menu = (s: AdminServer): MenuEntry[] => [
    {
      label: 'Open',
      icon: 'gauge',
      onSelect: () => void nav({ to: '/manage/servers/$id', params: { id: s.uuid } }),
    },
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
      onSelect: () => void run(`Starting ${s.name}`, () => power([s], 'start')),
    },
    {
      label: 'Restart',
      icon: 'refresh',
      onSelect: () => void run(`Restarting ${s.name}`, () => power([s], 'restart')),
    },
    { label: 'Stop', icon: 'stop', onSelect: () => void run(`Stopping ${s.name}`, () => power([s], 'stop')) },
    { label: 'Kill', icon: 'x', onSelect: () => setConfirm({ kind: 'kill', list: [s] }) },
    ...(canAdmin('servers.update')
      ? ([
          { kind: 'separator' },
          s.is_suspended
            ? {
                label: 'Unsuspend',
                icon: 'lock',
                onSelect: () => void run(`${s.name} unsuspended`, () => setSuspended(s, false)),
              }
            : { label: 'Suspend…', icon: 'lock', onSelect: () => setConfirm({ kind: 'suspend', list: [s] }) },
          {
            label: 'Transfer…',
            icon: 'arrr',
            onSelect: () => setMoving([s]),
          },
          ...(cannotMove(s)
            ? []
            : [{ label: 'Move to H0rizon…', icon: 'layers', onSelect: () => setToH0([s]) }]),
        ] as MenuEntry[])
      : []),
    ...(canAdmin('servers.delete')
      ? ([
          { kind: 'separator' },
          {
            label: 'Delete…',
            icon: 'trash',
            danger: true,
            onSelect: () => setConfirm({ kind: 'delete', list: [s] }),
          },
        ] as MenuEntry[])
      : []),
  ];
  const facet = (name: string, values: string[], on: string[], set: (v: string[]) => void) => (
    <Menu
      trigger={
        <button type="button" className="fchip add">
          <Icon name="plus" size={12} />
          {name}
        </button>
      }
      items={values.map((v) => ({
        kind: 'check' as const,
        label: v,
        checked: on.includes(v),
        onCheckedChange: (c: boolean) => set(c ? [...on, v] : on.filter((x) => x !== v)),
      }))}
    />
  );
  const stateLabel = (k: string) => STATES.find(([x]) => x === k)?.[1] ?? k;
  const chips: [string, string[], () => void][] = [
    ['Status', fState.map(stateLabel), () => setState([])],
    ['Node', fNode, () => setFNode([])],
    ['Egg', fEgg, () => setFEgg([])],
  ];
  const nodeNames = [...new Set(all.map((s) => s.node.name))].sort();
  const eggNames = [...new Set(all.map((s) => s.egg.name))].sort();
  const filtered = fState.length + fNode.length + fEgg.length > 0 || !!n;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/servers">
          Servers
        </Link>
        <Icon name="chevr" size={14} />
        <span>{fState.length === 1 ? stateLabel(fState[0] as string) : 'All servers'}</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Servers <small>{all.length}</small>
          </h2>
          <p>Every server on every node, with its owner, node and egg.</p>
        </div>
        {canAdmin('servers.create') ? (
          <>
            <Button
              variant="outline"
              icon="upload"
              disabled
              title="Calagopus has no server import; create the server and upload its files, or transfer it from another node."
            >
              Import
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              Create server
            </Button>
            <CreateServerDialog open={creating} onOpenChange={setCreating} />
          </>
        ) : null}
      </div>
      <div className="atool">
        <div className="spill" style={{ width: 240 }}>
          <Icon name="search" size={14} />
          <input
            placeholder="Name, id, owner, IP or external id"
            aria-label="Search servers"
            value={find}
            onChange={(e) => {
              setFind(e.target.value);
              setPage(0);
            }}
          />
        </div>
        {chips
          .filter(([, v]) => v.length)
          .map(([k, v, clear]) => (
            <span className="fchip" key={k}>
              <span className="fk">{k}</span>
              {v.join(', ')}
              <button type="button" aria-label={`Remove ${k.toLowerCase()} filter`} onClick={clear}>
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
        <Menu
          trigger={
            <button type="button" className="fchip add">
              <Icon name="plus" size={12} />
              Filter
            </button>
          }
          items={[
            { kind: 'label', label: 'Status' },
            ...STATES.map(([k, l]) => ({
              kind: 'check' as const,
              label: l,
              checked: fState.includes(k),
              onCheckedChange: (c: boolean) => setState(c ? [...fState, k] : fState.filter((x) => x !== k)),
            })),
            { kind: 'separator' },
            { kind: 'label', label: 'Node' },
            ...nodeNames.map((v) => ({
              kind: 'check' as const,
              label: v,
              checked: fNode.includes(v),
              onCheckedChange: (c: boolean) => setFNode(c ? [...fNode, v] : fNode.filter((x) => x !== v)),
            })),
          ]}
        />
        {eggNames.length > 1 ? facet('Egg', eggNames, fEgg, setFEgg) : null}
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFind('');
              setFNode([]);
              setFEgg([]);
              setState([]);
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{
          ['--cols' as string]:
            '28px 116px minmax(132px,1.4fr) minmax(0,1fr) 64px 72px 130px 96px minmax(0,.8fr) 32px',
        }}
      >
        <div className="r h">
          <Checkbox
            label="Select all"
            checked={allOn ? true : someOn ? 'mixed' : false}
            onChange={() => {
              const n2 = new Set(sel);
              for (const r of slice) {
                if (allOn) n2.delete(r.s.uuid);
                else n2.add(r.s.uuid);
              }
              setSel(n2);
            }}
          />
          <span>Status</span>
          <span>Name ↑</span>
          <span className="x">Owner</span>
          <span className="x">Node</span>
          <span className="x">Egg</span>
          <span className="x">Address</span>
          <span className="x">Memory</span>
          <span className="x">H0rizon</span>
          <span />
        </div>
        {q.isPending ? (
          [0, 1, 2].map((k) => (
            <div className="r skr" key={k} aria-hidden="true">
              <span className="skel" style={{ width: 16, height: 16, borderRadius: 4 }} />
              <span className="skel" style={{ width: '70%' }} />
              <span className="skel" style={{ width: '60%' }} />
            </div>
          ))
        ) : q.isError ? (
          <div className="erow">
            <b>The server list isn’t available</b>
            {(q.error as Error).message}
          </div>
        ) : slice.length ? (
          slice.map(({ s, st }) => {
            const used = mem.get(s.uuid);
            const limit = (s.limits as { memory?: number }).memory ?? 0;
            const v =
              used !== undefined && limit ? Math.min(100, Math.round((used / (limit * 1048576)) * 100)) : 0;
            const live = st.key === 'running' || st.key === 'starting';
            return (
              // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
              <div
                className={sel.has(s.uuid) ? 'r sel' : 'r'}
                key={s.uuid}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button,a,[role=menu]')) return;
                  void nav({ to: '/manage/servers/$id', params: { id: s.uuid } });
                }}
              >
                <Checkbox
                  label={`Select ${s.name}`}
                  checked={sel.has(s.uuid)}
                  onChange={(c) => {
                    const n2 = new Set(sel);
                    if (c) n2.add(s.uuid);
                    else n2.delete(s.uuid);
                    setSel(n2);
                  }}
                />
                <span className="chip">
                  <span className={`dot ${st.dot}`} />
                  {st.label}
                </span>
                <span className="nm" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <span
                    className="tile h0-tile28"
                    style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}
                  >
                    {ini(s.name)}
                  </span>
                  <span className="nm">
                    <Link to="/manage/servers/$id" params={{ id: s.uuid }} className="h0-plain">
                      <b>{s.name}</b>
                    </Link>
                    <small className="mono">{s.uuid_short}</small>
                  </span>
                </span>
                <span className="who x">
                  <span className="ava">{ini(s.owner.username)}</span>
                  {s.owner.username}
                </span>
                <span className="x">{s.node.name}</span>
                <span className="x">{s.egg.name}</span>
                <span className="mono x" style={{ fontSize: 12 }}>
                  {s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : '—'}
                </span>
                <span className="x">
                  <span
                    className={v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr'}
                    style={{ ['--v' as string]: `${v}%` }}
                  >
                    <i />
                    {live && used !== undefined ? bytes(used, 0) : '—'} /{' '}
                    {limit ? bytes(limit * 1048576, 0) : '∞'}
                  </span>
                </span>
                <span className="tags x">
                  {/h0rizon/i.test(s.egg.name) ? (
                    <span className="atag">
                      <Icon name="layers" size={12} />
                      Instances
                    </span>
                  ) : null}
                  {s.is_suspended ? (
                    <span className="atag">
                      <Icon name="lock" size={12} />
                      Locked
                    </span>
                  ) : null}
                </span>
                <span className="acts">
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${s.name}`} />}
                    items={menu(s)}
                  />
                </span>
              </div>
            );
          })
        ) : (
          <div className="erow">
            <b>{filtered ? 'No results for these filters' : 'No servers yet'}</b>
            {filtered ? 'Clear the filters to see every server.' : 'Create one to get started.'}
          </div>
        )}
        <div className="pgft">
          <span>
            Showing {rows.length ? pg * per + 1 : 0}–{Math.min(rows.length, pg * per + per)} of {rows.length}
          </span>
          <span className="grow" />
          <span className="x">Rows per page</span>
          <Select
            label="Rows per page"
            value={String(per)}
            onChange={(x) => {
              setPer(Number(x));
              setPage(0);
            }}
            options={['10', '25', '50', '100'].map((x) => ({ value: x, label: x }))}
          />
          <span>
            Page {pg + 1} of {pages}
          </span>
          <IconButton icon="back" label="First page" disabled={pg === 0} onClick={() => setPage(0)} />
          <IconButton icon="arrl" label="Previous page" disabled={pg === 0} onClick={() => setPage(pg - 1)} />
          <IconButton
            icon="arrr"
            label="Next page"
            disabled={pg >= pages - 1}
            onClick={() => setPage(pg + 1)}
          />
          <IconButton
            icon="chevr"
            label="Last page"
            disabled={pg >= pages - 1}
            onClick={() => setPage(pages - 1)}
          />
        </div>
      </div>
      {picked.length ? (
        <div className="selpop" role="toolbar" aria-label={`${picked.length} selected`}>
          <span className="cnt">
            {picked.length} selected
            <IconButton icon="x" label="Clear selection" onClick={() => setSel(new Set())} />
          </span>
          <span className="sep" />
          <Menu
            trigger={
              <Button aria-label="Power" variant="ghost" icon="play">
                <span className="lbl">Power</span>
                <Icon name="chev" size={12} />
              </Button>
            }
            items={[
              {
                label: 'Start',
                icon: 'play',
                onSelect: () =>
                  void bulk(`Starting ${picked.length} servers`, picked, (x) => power([x], 'start')),
              },
              {
                label: 'Restart',
                icon: 'refresh',
                onSelect: () =>
                  void bulk(`Restarting ${picked.length} servers`, picked, (x) => power([x], 'restart')),
              },
              {
                label: 'Stop',
                icon: 'stop',
                onSelect: () =>
                  void bulk(`Stopping ${picked.length} servers`, picked, (x) => power([x], 'stop')),
              },
              { kind: 'separator' },
              {
                label: 'Kill…',
                icon: 'x',
                danger: true,
                onSelect: () => setConfirm({ kind: 'kill', list: picked }),
              },
            ]}
          />
          {canAdmin('servers.update') ? (
            <>
              <Button
                aria-label="Suspend"
                variant="ghost"
                icon="lock"
                onClick={() => setConfirm({ kind: 'suspend', list: picked })}
              >
                <span className="lbl">Suspend</span>
              </Button>
              <Button aria-label="Transfer" variant="ghost" icon="arrr" onClick={() => setMoving(picked)}>
                <span className="lbl">Transfer</span>
              </Button>
              {picked.some((x) => !cannotMove(x)) ? (
                <Button
                  aria-label="Move to H0rizon"
                  variant="ghost"
                  icon="layers"
                  onClick={() => setToH0(picked)}
                >
                  <span className="lbl">Move to H0rizon</span>
                </Button>
              ) : null}
            </>
          ) : null}
          {canAdmin('servers.delete') ? (
            <>
              <span className="sep" />
              <button
                type="button"
                className="pbtn gh dng"
                aria-label="Delete"
                onClick={() => setConfirm({ kind: 'delete', list: picked })}
              >
                <Icon name="trash" size={14} />
                <span className="lbl">Delete</span>
              </button>
            </>
          ) : null}
          <Kbd keys={['Esc']} />
        </div>
      ) : null}
      <MoveDialog
        servers={toH0 ?? []}
        open={!!toH0}
        onOpenChange={(o) => !o && setToH0(null)}
        onStarted={() => setSel(new Set())}
      />
      <TransferDialog
        servers={moving ?? []}
        open={!!moving}
        onOpenChange={(o) => !o && setMoving(null)}
        onStarted={() => setSel(new Set())}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone={confirm?.kind === 'delete' ? 'bad' : 'warn'}
        icon={confirm?.kind === 'delete' ? 'trash' : confirm?.kind === 'kill' ? 'x' : 'lock'}
        title={
          confirm
            ? `${confirm.kind === 'delete' ? 'Delete' : confirm.kind === 'kill' ? 'Kill' : 'Suspend'} ${
                confirm.list.length === 1 ? confirm.list[0]?.name : `${confirm.list.length} servers`
              }?`
            : ''
        }
        description={
          confirm?.kind === 'delete'
            ? 'Its files are removed from the node. Backups stay. This can’t be undone.'
            : confirm?.kind === 'kill'
              ? 'The process ends at once, without saving the world.'
              : 'Owners and users can’t open or start it until you unsuspend it.'
        }
        typeToConfirm={
          confirm?.kind === 'delete'
            ? confirm.list.length === 1
              ? confirm.list[0]?.name
              : 'delete'
            : undefined
        }
        confirmLabel={confirm?.kind === 'delete' ? 'Delete' : confirm?.kind === 'kill' ? 'Kill' : 'Suspend'}
        busy={busy}
        onConfirm={() => {
          if (!confirm) return;
          const l = confirm.list;
          if (l.length > 1) {
            if (confirm.kind === 'delete') void bulk(`Deleting ${l.length} servers`, l, deleteServer);
            else if (confirm.kind === 'kill')
              void bulk(`Killing ${l.length} servers`, l, (x) => power([x], 'kill'));
            else void bulk(`Suspending ${l.length} servers`, l, (x) => setSuspended(x, true));
          } else if (confirm.kind === 'delete')
            void run(`${l[0]?.name} deleted`, () => Promise.all(l.map(deleteServer)));
          else if (confirm.kind === 'kill') void run('Killed', () => power(l, 'kill'));
          else void run('Suspended', () => Promise.all(l.map((s) => setSuspended(s, true))));
        }}
      />
    </div>
  );
}

export { adminKey };

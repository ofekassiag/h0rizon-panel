import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useAccount, useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { toast, toastError } from '@/stores/toast';
import { ServerCard } from './ServerCard';

/** Calagopus dashboard (docs /docs/panel/features/dashboard/servers): All / Grouped, search, bulk power. */
type Power = 'start' | 'restart' | 'stop';
const POWER_PERM: Record<Power, string> = {
  start: 'control.start',
  restart: 'control.restart',
  stop: 'control.stop',
};
const GROUP_MAX = 100;
const groupsKey = ['server-groups'] as const;
type Group = { uuid: string; name: string; order: number; server_order: string[]; created: string };

async function bulkPower(servers: ApiServer[], action: Power) {
  let ok = 0;
  let failed = 0;
  for (const s of servers) {
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/power', {
          params: { path: { server: s.uuid } },
          body: { action },
        }),
      );
      ok++;
    } catch {
      failed++;
    }
  }
  if (ok)
    toast(
      `${action[0]?.toUpperCase()}${action.slice(1)} sent to ${ok} server${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}`,
    );
  else if (failed) toastError(`${action} failed for ${failed} server${failed === 1 ? '' : 's'}`);
}

function BulkBar({ selected, onClear }: { selected: ApiServer[]; onClear: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!selected.length) return null;
  const run = async (a: Power) => {
    setBusy(true);
    await bulkPower(
      selected.filter((s) => can(s, POWER_PERM[a])),
      a,
    );
    setBusy(false);
  };
  return (
    <div
      className="card ck2"
      role="toolbar"
      aria-label="Bulk power actions"
      style={{ alignItems: 'center', gap: 8 }}
    >
      <span className="grow">{selected.length} selected</span>
      {(['start', 'restart', 'stop'] as Power[]).map((a) => {
        const n = selected.filter((s) => can(s, POWER_PERM[a])).length;
        return (
          <button
            key={a}
            type="button"
            className={a === 'stop' ? 'pbtn dng' : 'pbtn ol'}
            disabled={busy || !n}
            onClick={() => void run(a)}
          >
            {a[0]?.toUpperCase()}
            {a.slice(1)} ({n})
          </button>
        );
      })}
      <button type="button" className="pbtn" onClick={onClear}>
        Cancel
      </button>
    </div>
  );
}

export function ServersSection() {
  const nav = useNavigate();
  const account = useAccount();
  const [tab, setTab] = useState<'all' | 'grouped'>(() => {
    try {
      return localStorage.getItem('h0.dash.tab') === 'grouped' ? 'grouped' : 'all';
    } catch {
      return 'all';
    }
  });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [showOther, setShowOther] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    try {
      localStorage.setItem('h0.dash.tab', tab);
    } catch {
      /* storage unavailable */
    }
  }, [tab]);
  const u = account.data;
  const canSeeOther = !!u && (u.admin || (u.role?.admin_permissions ?? []).includes('servers.read'));
  const mine = useServers(q);
  const other = useServers(q, true);
  const otherOn = canSeeOther && showOther;
  const list = useMemo(
    () => [
      ...((mine.data?.data ?? []) as ApiServer[]),
      ...(otherOn ? ((other.data?.data ?? []) as ApiServer[]) : []),
    ],
    [mine.data, other.data, otherOn],
  );
  const toggle = (id: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const all = useMemo(() => new Map(list.map((s) => [s.uuid, s])), [list]);
  const sel = [...selected].map((id) => all.get(id)).filter(Boolean) as ApiServer[];

  return (
    <section aria-label="Servers">
      <div className="hdr">
        <div className="tabs grow" role="tablist" aria-label="Server views" style={{ margin: 0 }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={tab === 'all' ? 'tab on' : 'tab'}
            onClick={() => setTab('all')}
          >
            All servers
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'grouped'}
            className={tab === 'grouped' ? 'tab on' : 'tab'}
            onClick={() => setTab('grouped')}
          >
            Grouped
          </button>
        </div>
        {canSeeOther ? (
          <span className="swb">
            <button
              type="button"
              role="switch"
              aria-checked={showOther}
              aria-label="Show other users' servers"
              className="swb"
              onClick={() => setShowOther(!showOther)}
            >
              <span className={showOther ? 'sw on' : 'sw'}>
                <i />
              </span>
            </button>
            <small>Other users' servers</small>
          </span>
        ) : null}
        {tab === 'all' ? (
          <label className="spill">
            <Icon name="search" size={14} />
            <input
              aria-label="Search servers"
              placeholder="Search · Enter opens the first"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && list[0]) nav(`/servers/${list[0].uuid}`);
              }}
            />
          </label>
        ) : null}
      </div>
      <BulkBar selected={sel} onClear={() => setSelected(new Set())} />
      {tab === 'all' ? (
        mine.isPending ? (
          <Loading label="Loading servers">
            <div className="grid">
              <Skeleton h={128} r={14} />
              <Skeleton h={128} r={14} />
            </div>
          </Loading>
        ) : mine.error ? (
          <ErrorState error={mine.error} onRetry={() => mine.refetch()} />
        ) : !list.length ? (
          <EmptyState>{q ? `No servers match “${q}”.` : 'No servers yet.'}</EmptyState>
        ) : (
          <div className="grid">
            {list.map((s) => (
              <ServerCard
                key={s.uuid}
                server={s}
                selected={selected.has(s.uuid)}
                onSelect={() => toggle(s.uuid)}
              />
            ))}
          </div>
        )
      ) : (
        <Groups all={list} selected={selected} onToggle={toggle} />
      )}
    </section>
  );
}

function useGroups() {
  return useQuery({
    queryKey: groupsKey,
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/groups')).then((d) =>
        [...(d.server_groups as Group[])].sort((a, b) => a.order - b.order),
      ),
  });
}

function Groups({
  all,
  selected,
  onToggle,
}: {
  all: ApiServer[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const qc = useQueryClient();
  const groups = useGroups();
  const refresh = () => qc.invalidateQueries({ queryKey: groupsKey });
  const err = (e: unknown, f: string) => toastError(e instanceof ApiError ? e.messages.join(' ') || f : f);
  const create = useMutation({
    mutationFn: (name: string) =>
      unwrap(api.POST('/api/client/servers/groups', { body: { name, server_order: [] } })),
    onSuccess: () => {
      toast('Group created');
      void refresh();
    },
    onError: (e) => err(e, 'Creating the group failed'),
  });
  const reorder = useMutation({
    mutationFn: (order: string[]) =>
      unwrap(api.PUT('/api/client/servers/groups/order', { body: { server_group_order: order } })),
    onSettled: () => void refresh(),
    onError: (e) => err(e, 'Reordering failed'),
  });
  if (groups.isPending) return <Skeleton h={120} r={14} />;
  if (groups.error) return <ErrorState error={groups.error} onRetry={() => groups.refetch()} />;
  const list = groups.data;
  const move = (i: number, d: -1 | 1) => {
    const ids = list.map((g) => g.uuid);
    const j = i + d;
    [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
    reorder.mutate(ids);
  };
  return (
    <>
      <p className="mute" style={{ marginTop: 0 }}>
        Groups are personal: they only organise servers for you and never change who has access.
      </p>
      {!list.length ? <EmptyState>No groups yet.</EmptyState> : null}
      {list.map((g, i) => (
        <GroupView
          key={g.uuid}
          group={g}
          all={all}
          selected={selected}
          onToggle={onToggle}
          first={i === 0}
          last={i === list.length - 1}
          onMove={(d) => move(i, d)}
          onChanged={() => void refresh()}
        />
      ))}
      <div className="hdr" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="pbtn ol"
          disabled={create.isPending}
          onClick={async () => {
            const name = await promptDialog({
              title: 'Create group',
              confirmLabel: 'Create',
              input: {
                label: 'Group name',
                placeholder: 'Game servers',
                validate: (v) => (v.trim().length >= 2 && v.trim().length <= 31 ? null : '2–31 characters.'),
              },
            });
            if (name) create.mutate(name.trim());
          }}
        >
          <Icon name="plus" size={14} /> Create group
        </button>
      </div>
    </>
  );
}

function GroupView({
  group,
  all,
  selected,
  onToggle,
  first,
  last,
  onMove,
  onChanged,
}: {
  group: Group;
  all: ApiServer[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  first: boolean;
  last: boolean;
  onMove: (d: -1 | 1) => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const members = useQuery({
    queryKey: [...groupsKey, group.uuid, 'servers'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/groups/{server_group}', {
          params: { path: { server_group: group.uuid }, query: { page: 1, per_page: GROUP_MAX } },
        }),
      ).then((d) => d.servers.data as ApiServer[]),
    enabled: open,
  });
  const path = { params: { path: { server_group: group.uuid } } };
  const patch = async (server_order: string[], name = group.name, msg?: string) => {
    try {
      await unwrap(
        api.PATCH('/api/client/servers/groups/{server_group}', { ...path, body: { name, server_order } }),
      );
      if (msg) toast(msg);
    } catch (e) {
      toastError(
        e instanceof ApiError
          ? e.messages.join(' ') || 'Updating the group failed'
          : 'Updating the group failed',
      );
    } finally {
      onChanged();
      void members.refetch();
    }
  };
  const order = group.server_order;
  const byId = new Map((members.data ?? []).map((s) => [s.uuid, s]));
  const ordered = order.map((id) => byId.get(id)).filter(Boolean) as ApiServer[];
  const f = filter.trim().toLowerCase();
  const shown = f ? ordered.filter((s) => s.name.toLowerCase().includes(f)) : ordered;
  const candidates = all.filter((s) => !order.includes(s.uuid));
  const [pick, setPick] = useState<Set<string>>(new Set());

  const moveServer = (id: string, d: -1 | 1) => {
    const ids = [...order];
    const i = ids.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
    void patch(ids);
  };

  return (
    <section className="card" aria-label={`Group ${group.name}`} style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <button
          type="button"
          className="ib"
          aria-expanded={open}
          aria-label={open ? `Collapse ${group.name}` : `Expand ${group.name}`}
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? 'chev' : 'chevr'} size={14} />
        </button>
        <b className="grow">
          {group.name} <span className="chip">{order.length}</span>
        </b>
        {open ? (
          <label className="spill">
            <Icon name="search" size={14} />
            <input
              aria-label={`Search in ${group.name}`}
              placeholder="Filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        ) : null}
        <button
          type="button"
          className="ib"
          aria-label={`Add servers to ${group.name}`}
          disabled={order.length >= GROUP_MAX}
          title={order.length >= GROUP_MAX ? `A group holds at most ${GROUP_MAX} servers` : undefined}
          onClick={() => {
            setPick(new Set());
            setAdding(!adding);
          }}
        >
          <Icon name="plus" size={14} />
        </button>
        <Menu
          label={`Actions for ${group.name}`}
          placement="bottom-end"
          trigger={(pp) => (
            <button type="button" className="ib" aria-label={`Actions for ${group.name}`} {...pp}>
              <Icon name="dots" />
            </button>
          )}
          entries={[
            ...(['start', 'restart', 'stop'] as Power[]).map((a) => ({
              type: 'item' as const,
              label: `${a[0]?.toUpperCase()}${a.slice(1)} all`,
              onSelect: () =>
                void bulkPower(
                  ordered.filter((s) => can(s, POWER_PERM[a])),
                  a,
                ),
            })),
            { type: 'sep' as const },
            {
              type: 'item' as const,
              label: 'Rename',
              onSelect: async () => {
                const name = await promptDialog({
                  title: 'Rename group',
                  confirmLabel: 'Save',
                  input: {
                    label: 'Group name',
                    value: group.name,
                    validate: (v) =>
                      v.trim().length >= 2 && v.trim().length <= 31 ? null : '2–31 characters.',
                  },
                });
                if (name) void patch(order, name.trim(), 'Group renamed');
              },
            },
            { type: 'item' as const, label: 'Move up', disabled: first, onSelect: () => onMove(-1) },
            { type: 'item' as const, label: 'Move down', disabled: last, onSelect: () => onMove(1) },
            { type: 'sep' as const },
            {
              type: 'item' as const,
              label: 'Delete group',
              danger: true,
              onSelect: async () => {
                const ok = await confirmDialog({
                  title: `Delete “${group.name}”?`,
                  message: 'The servers in it are not deleted; they are just ungrouped.',
                  confirmLabel: 'Delete',
                  danger: true,
                });
                if (!ok) return;
                try {
                  await unwrap(api.DELETE('/api/client/servers/groups/{server_group}', path));
                  toast('Group deleted');
                } catch (e) {
                  toastError(e instanceof ApiError ? e.message : 'Deleting the group failed');
                }
                onChanged();
              },
            },
          ]}
        />
      </div>
      {adding ? (
        <div
          className="lst"
          style={{ marginTop: 8 }}
          role="group"
          aria-label={`Pick servers for ${group.name}`}
        >
          {!candidates.length ? (
            <p className="mute">Every server you can see is already in this group.</p>
          ) : null}
          {candidates.map((s) => (
            <button
              key={s.uuid}
              type="button"
              role="checkbox"
              aria-checked={pick.has(s.uuid)}
              className="lr swb"
              style={{ width: '100%', textAlign: 'left' }}
              onClick={() =>
                setPick((cur) => {
                  const n = new Set(cur);
                  if (n.has(s.uuid)) n.delete(s.uuid);
                  else n.add(s.uuid);
                  return n;
                })
              }
            >
              <span className={pick.has(s.uuid) ? 'cb on' : 'cb'} />
              <span className="grow">{s.name}</span>
            </button>
          ))}
          <div className="hdr" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="pbtn ol" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="pbtn wh"
              disabled={!pick.size || order.length + pick.size > GROUP_MAX}
              onClick={() => {
                const add = candidates.filter((s) => pick.has(s.uuid)).map((s) => s.uuid);
                setAdding(false);
                void patch(
                  [...order, ...add],
                  group.name,
                  `Added ${add.length} server${add.length === 1 ? '' : 's'}`,
                );
              }}
            >
              Add {pick.size || ''}
            </button>
          </div>
        </div>
      ) : null}
      {open ? (
        members.isPending ? (
          <Skeleton h={100} r={14} />
        ) : members.error ? (
          <ErrorState error={members.error} onRetry={() => members.refetch()} />
        ) : !shown.length ? (
          <p className="mute">{f ? 'No servers match.' : 'This group is empty. Use + to add servers.'}</p>
        ) : (
          <div className="grid" style={{ marginTop: 8 }}>
            {shown.map((s) => (
              <ServerCard
                key={s.uuid}
                server={s}
                selected={selected.has(s.uuid)}
                onSelect={() => onToggle(s.uuid)}
                actions={
                  <>
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Move ${s.name} earlier`}
                      disabled={order[0] === s.uuid}
                      onClick={() => moveServer(s.uuid, -1)}
                    >
                      <Icon name="arrl" size={14} />
                    </button>
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Move ${s.name} later`}
                      disabled={order.at(-1) === s.uuid}
                      onClick={() => moveServer(s.uuid, 1)}
                    >
                      <Icon name="arrr" size={14} />
                    </button>
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Remove ${s.name} from ${group.name}`}
                      onClick={() =>
                        void patch(
                          order.filter((x) => x !== s.uuid),
                          group.name,
                          `Removed ${s.name} from ${group.name}`,
                        )
                      }
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </>
                }
              />
            ))}
          </div>
        )
      ) : null}
    </section>
  );
}

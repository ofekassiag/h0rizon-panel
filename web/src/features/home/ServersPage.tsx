// Servers (/servers), the Home page after Overview (NavBar). It does a different job from Overview's cards:
// - All and Mine: every server you can open as the design system's data table (Table: `.atool` search and
//   filter chips, `.acard.atb` with sortable headers, status first, meters, `.acts` row menu). For finding and
//   comparing servers once there are many; the whole row opens the server.
// - Shared (`?show=shared`, the old /shared page, folded in by the owner 2026-11-28): the servers other people
//   shared with you, as "access passes": what you can do on each one (the permission areas, ticked or not) so a
//   subuser never has to guess why a button is missing.
// Data: core `GET /api/client/servers` (is_owner, permissions) and each server's `resources` [Verified: openapi.json].

import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, PowerState, ResourceUsage } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { serverTypeLabel } from '@h0/core/minecraft/software';
import { describeStatus } from '@h0/core/status';
import { Chip, EmptyState, Icon, IconButton, Menu, type MenuEntry, Segmented, Skeleton, Tile } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { qk, useServers } from '@/api/queries';
import { address, copyAddress, isOn, memLimitOf, memPct, PowerButton, type Res } from './HomePage';
import { PERM_WORDS } from './insights';

function useFleet(list: ApiServer[]) {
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
  return new Map<string, Res>(list.map((s, i) => [s.uuid, res[i]?.data]));
}

const statusOf = (s: ApiServer, r: Res) => describeStatus(s, (r?.state ?? null) as PowerState | null);

type SortKey = 'name' | 'status' | 'cpu' | 'memory' | 'disk';
type Show = 'all' | 'mine' | 'shared';

function ini(n: string) {
  return (
    n
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

export function ServersPage() {
  const nav = useNavigate();
  const q = useServers('', false);
  const list = q.data ?? [];
  const byId = useFleet(list);
  const [find, setFind] = useState('');
  const search = useSearch({ strict: false }) as { show?: 'mine' | 'shared' };
  const show: Show = search.show ?? 'all';
  const setShow = (v: Show) =>
    void nav({ to: '/servers', search: v === 'all' ? {} : { show: v }, replace: true } as never);
  const [states, setStates] = useState<string[]>([]);
  const [places, setPlaces] = useState<string[]>([]);
  const [sort, setSort] = useState<{ k: SortKey; up: boolean }>({ k: 'name', up: true });
  const n = find.trim().toLowerCase();
  const labelOf = (s: ApiServer) => statusOf(s, byId.get(s.uuid)).label;
  const allStates = [...new Set(list.map(labelOf))].sort();
  const allPlaces = [...new Set(list.map((s) => s.location_name))].sort();
  const val = (s: ApiServer): number | string => {
    const r = byId.get(s.uuid);
    if (sort.k === 'name') return s.name.toLowerCase();
    if (sort.k === 'status') return isOn(r) ? 0 : 1;
    if (sort.k === 'cpu') return r?.cpu_absolute ?? -1;
    if (sort.k === 'memory') return r?.memory_bytes ?? -1;
    return r?.disk_bytes ?? -1;
  };
  const rows = list
    .filter(
      (s) =>
        (show === 'all' || (show === 'mine' ? s.is_owner : !s.is_owner)) &&
        (!states.length || states.includes(labelOf(s))) &&
        (!places.length || places.includes(s.location_name)) &&
        (!n ||
          [s.name, s.uuid_short, s.node_name, s.location_name, s.egg?.name ?? '', address(s) ?? '']
            .join(' ')
            .toLowerCase()
            .includes(n)),
    )
    .sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name);
      return sort.up ? c : -c;
    });
  const shared = list.filter((s) => !s.is_owner).length;
  const filtered = !!n || states.length > 0 || places.length > 0 || show !== 'all';
  const head = (k: SortKey, label: string, cls?: string) => {
    const on = sort.k === k;
    return (
      <span className={cls}>
        <button
          type="button"
          className={on ? 'h0-sort on' : 'h0-sort'}
          onClick={() => setSort(on ? { k, up: !sort.up } : { k, up: k === 'name' || k === 'status' })}
        >
          {label}
          {on ? <span aria-hidden="true">{sort.up ? ' ↑' : ' ↓'}</span> : null}
          <span className="h0-sr">{on ? (sort.up ? ', sorted up' : ', sorted down') : ', sort'}</span>
        </button>
      </span>
    );
  };
  const facet = (name: string, values: string[], on: string[], set: (v: string[]) => void) =>
    values.length > 1 ? (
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
    ) : null;
  const menu = (s: ApiServer): MenuEntry[] => {
    const addr = address(s);
    return [
      {
        label: 'Open',
        icon: 'gauge',
        onSelect: () => void nav({ to: '/servers/$id', params: { id: s.uuid_short } }),
      },
      {
        label: 'Files',
        icon: 'folder',
        onSelect: () => void nav({ to: '/servers/$id/files', params: { id: s.uuid_short } as never }),
      },
      ...(addr
        ? ([{ label: 'Copy address', icon: 'copy', onSelect: () => copyAddress(addr) }] as MenuEntry[])
        : []),
    ];
  };
  return (
    <div className="hm h0-srvs">
      <div className="hm-h">
        <div className="grow">
          <h1 className="h0-h2">
            Servers <small className="mute">{list.length || ''}</small>
          </h1>
          <div className="meta">
            Every server you can open
            {shared ? `, ${shared} shared with you` : ''}. Sort, filter, or click a row to open it.
          </div>
        </div>
      </div>
      <div className="atool">
        <div className="spill">
          <Icon name="search" size={14} />
          <input
            placeholder="Search servers"
            aria-label="Search servers"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
        {shared ? (
          <Segmented
            label="Whose servers"
            value={show}
            onChange={setShow}
            options={[
              { value: 'all', label: 'All' },
              { value: 'mine', label: 'Mine' },
              { value: 'shared', label: 'Shared' },
            ]}
          />
        ) : null}
        {(
          [
            ['Status', states, () => setStates([])],
            ['Place', places, () => setPlaces([])],
          ] as const
        )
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
        {facet('Status', allStates, states, setStates)}
        {facet('Place', allPlaces, places, setPlaces)}
        {filtered ? (
          <button
            type="button"
            className="fchip add"
            onClick={() => {
              setFind('');
              setStates([]);
              setPlaces([]);
              setShow('all');
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {show === 'shared' ? (
        <SharedPasses
          list={rows}
          byId={byId}
          filtered={filtered && (!!n || states.length > 0 || places.length > 0)}
        />
      ) : (
        <div
          className="acard atb h0-srvs-t"
          style={{
            ['--cols' as string]:
              '112px minmax(150px,1.5fr) minmax(0,1fr) 150px 72px minmax(120px,.9fr) minmax(110px,.8fr) 32px',
          }}
        >
          <div className="r h">
            {head('status', 'Status')}
            {head('name', 'Name')}
            <span className="x">Place</span>
            <span className="x">Address</span>
            {head('cpu', 'CPU', 'x num')}
            {head('memory', 'Memory', 'x')}
            {head('disk', 'Disk', 'x')}
            <span />
          </div>
          {q.isPending ? (
            [0, 1, 2].map((k) => (
              <div className="r skr" key={k} aria-hidden="true">
                <Skeleton w="70%" h={12} />
                <Skeleton w="60%" h={12} />
              </div>
            ))
          ) : q.isError ? (
            <div className="erow">
              <b>Couldn’t load your servers</b>
              {q.error.message}
            </div>
          ) : rows.length ? (
            rows.map((s) => {
              const r = byId.get(s.uuid);
              const st = statusOf(s, r);
              const live = isOn(r);
              const mem = Math.round(memPct(s, r));
              const memLim = memLimitOf(s, r);
              const diskLim = s.limits.disk * 1048576;
              const disk = r && diskLim ? Math.round((r.disk_bytes / diskLim) * 100) : 0;
              const addr = address(s);
              return (
                // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
                <div
                  className="r"
                  key={s.uuid}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button,a,[role=menu]')) return;
                    void nav({ to: '/servers/$id', params: { id: s.uuid_short } });
                  }}
                >
                  <span className="chip">
                    <span className={`dot ${st.tone}`} />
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
                      <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-plain">
                        <b>{s.name}</b>
                      </Link>
                      <small>
                        {serverTypeLabel(s.egg?.name)}
                        {s.is_owner ? '' : ' · shared with you'}
                      </small>
                    </span>
                  </span>
                  <span className="nm x">
                    <span>{s.location_name}</span>
                    <small>{s.node_name}</small>
                  </span>
                  <span className="mono x" style={{ fontSize: 12 }}>
                    {addr ?? '—'}
                  </span>
                  <span className="x num">{live && r ? `${Math.round(r.cpu_absolute)} %` : '—'}</span>
                  <span className="x">
                    <span
                      className={mem >= 95 ? 'mtr full' : mem >= 90 ? 'mtr hi' : 'mtr'}
                      style={{ ['--v' as string]: `${live ? mem : 0}%` }}
                    >
                      <i />
                      {live && r ? bytes(r.memory_bytes, 0) : '—'} / {memLim ? bytes(memLim, 0) : '∞'}
                    </span>
                  </span>
                  <span className="x">
                    <span
                      className={disk >= 95 ? 'mtr full' : disk >= 90 ? 'mtr hi' : 'mtr'}
                      style={{ ['--v' as string]: `${disk}%` }}
                    >
                      <i />
                      {r ? bytes(r.disk_bytes, 0) : '—'} / {diskLim ? bytes(diskLim, 0) : '∞'}
                    </span>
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
              <b>{filtered ? 'Nothing matches' : 'No servers yet'}</b>
              {filtered
                ? 'Clear the filters to see every server.'
                : 'Ask an administrator to give you a server, or to add you to one.'}
            </div>
          )}
          {rows.length ? (
            <div className="pgft">
              <span>
                {rows.length === list.length
                  ? `${list.length} ${list.length === 1 ? 'server' : 'servers'}`
                  : `${rows.length} of ${list.length} servers`}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** One permission area: ticked when any permission in it is granted (or `*`). */
const hasArea = (perms: readonly string[], area: string) =>
  perms.includes('*') || perms.some((x) => x.startsWith(`${area}.`));
const AREA_ICON: Record<string, Parameters<typeof Icon>[0]['name']> = {
  control: 'list',
  files: 'folder',
  backups: 'archive',
  schedules: 'calendar',
  startup: 'play',
  database: 'layers',
  allocations: 'globe',
  users: 'users',
  settings: 'gear',
};

/** Shared on the Servers page: each server shared with you and what it lets you do. */
function SharedPasses({
  list,
  byId,
  filtered,
}: {
  list: ApiServer[];
  byId: Map<string, Res>;
  filtered: boolean;
}) {
  const shared = list.filter((s) => !s.is_owner);
  const full = shared.filter((s) => s.permissions.includes('*'));
  const some = shared.filter((s) => !s.permissions.includes('*'));
  const pass = (s: ApiServer) => {
    const r = byId.get(s.uuid);
    const st = statusOf(s, r);
    const addr = address(s);
    const areas = PERM_WORDS.map(([k, w]) => ({ k, w, on: hasArea(s.permissions, k) }));
    return (
      <article key={s.uuid} className={`hsc h0-pass${isOn(r) ? '' : ' off'}`}>
        <div className="hsc-h">
          <Tile name={s.name} hue={hue(s.name)} />
          <div className="grow">
            <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-cardlink">
              <b>{s.name}</b>
            </Link>
            <small>
              {serverTypeLabel(s.egg?.name)} · {s.location_name}
            </small>
          </div>
          <Chip tone={st.tone}>{st.label}</Chip>
        </div>
        <div className="h0-pass-c">
          <small className="mute">You can use</small>
          <ul aria-label={`What you can do on ${s.name}`}>
            {areas.map((a) => (
              <li key={a.k} className={a.on ? 'on' : undefined}>
                <Icon name={a.on ? (AREA_ICON[a.k] ?? 'check') : 'minus'} size={14} />
                {a.w}
                <span className="h0-sr">{a.on ? ', allowed' : ', not allowed'}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="hsc-f">
          <span className="cap">
            {s.permissions.includes('*')
              ? 'Same as the owner'
              : `${areas.filter((a) => a.on).length} of ${areas.length} areas`}
          </span>
          <span className="grow" />
          {addr ? (
            <IconButton icon="copy" label={`Copy ${s.name} address`} onClick={() => copyAddress(addr)} />
          ) : null}
          <PowerButton s={s} r={r} />
        </div>
      </article>
    );
  };
  return (
    <div className="h0-shared">
      <p className="meta mute">
        What each server shared with you lets you do. Need more? Ask the server’s owner: they choose it under
        Settings › Users.
      </p>
      {!shared.length ? (
        <EmptyState icon="users" accent title={filtered ? 'Nothing matches' : 'Nothing shared with you yet'}>
          {filtered
            ? 'Clear the filters to see every server shared with you.'
            : 'When someone adds you to their server, it shows up here with what you’re allowed to do on it.'}
        </EmptyState>
      ) : (
        <>
          {full.length ? (
            <section aria-label="Full access">
              <div className="hm-sec">
                <h2 className="h0-h3">Full access</h2>
                <span className="hint">{full.length}</span>
              </div>
              <div className="hm-srv h0-in-up">{full.map(pass)}</div>
            </section>
          ) : null}
          {some.length ? (
            <section aria-label="Some access">
              <div className="hm-sec">
                <h2 className="h0-h3">{full.length ? 'Some access' : 'Your shared servers'}</h2>
                <span className="hint">{some.length}</span>
              </div>
              <div className="hm-srv h0-in-up">{some.map(pass)}</div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

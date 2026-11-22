// Admin › Servers (design system AdminServerList, T1, redesigned with the owner 2026-11-21 as "Triage"): header with
// the count, a health bar whose legend filters (running, stopped, needs you), a "Needs you" card with the one fix each
// problem server needs, then the toolbar (search, filter chips, + Filter, Group, Sort), the `.acard.atb` table with
// optional group rows, the pager and the floating `.selpop` bulk bar. Create opens the create-server stepper.
// Import is shown as the preview has it but disabled: Calagopus has no server import. Data and actions:
// serverFleet.tsx. Motion and layout: the "Admin › All servers" section of index.css.

import { hue } from '@h0/core/hue';
import { canAdmin } from '@h0/core/permissions';
import { Button, Checkbox, Icon, IconButton, Kbd, Menu, Select } from '@h0/ds';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Fragment, useEffect, useState } from 'react';
import { adminKey } from './api';
import { cannotMove } from './move';
import {
  ATTENTION,
  address,
  ini,
  matches,
  memText,
  mtrClass,
  type Row,
  useFleet,
  useServerActions,
} from './serverFleet';

export { deleteServer, power, setSuspended } from './serverFleet';
export { adminKey };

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
const stateLabel = (k: string) => STATES.find(([x]) => x === k)?.[1] ?? k;

type Bucket = 'running' | 'offline' | 'attention';
type GroupBy = 'none' | 'status' | 'node' | 'location' | 'egg' | 'owner';
type SortBy = 'name' | 'memory' | 'status';
const BUCKETS: Bucket[] = ['running', 'offline', 'attention'];
const BUCKET_LABEL: Record<Bucket, string> = {
  running: 'Running',
  offline: 'Stopped',
  attention: 'Needs you',
};
const STATUS_ORDER: Bucket[] = ['attention', 'running', 'offline'];
const bucketOf = (r: Row): Bucket => (ATTENTION.has(r.st.key) ? 'attention' : r.live ? 'running' : 'offline');
const groupKey = (r: Row, g: GroupBy) =>
  g === 'status'
    ? bucketOf(r)
    : g === 'node'
      ? r.s.node.name
      : g === 'location'
        ? r.s.node.location.name
        : g === 'egg'
          ? r.s.egg.name
          : g === 'owner'
            ? r.s.owner.username
            : '';
const groupTitle = (k: string, g: GroupBy) => (g === 'status' ? BUCKET_LABEL[k as Bucket] : k);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A fine state filter (`?state=`) matches like the old list: Offline also takes Stopping and Unknown. */
const inState = (r: Row, f: string[]) =>
  !f.length ||
  f.includes(r.st.key) ||
  (f.includes('offline') && (r.st.key === 'stopping' || r.st.label === 'Unknown'));

/** What an admin does about each condition, in one line, with its one button. */
function fix(r: Row, a: ReturnType<typeof useServerActions>) {
  const s = r.s;
  switch (r.st.key) {
    case 'install_failed':
      return {
        why: `The install script failed on ${s.node.name}.`,
        label: 'See the log',
        on: () => a.open(s),
      };
    case 'restore_failed':
      return { why: 'A backup restore didn’t finish.', label: 'Open', on: () => a.open(s) };
    case 'suspended':
      return canAdmin('servers.update')
        ? { why: `${s.owner.username} can’t open or start it.`, label: 'Unsuspend', on: () => a.unsuspend(s) }
        : { why: `${s.owner.username} can’t open or start it.`, label: 'Open', on: () => a.open(s) };
    case 'transferring':
      return {
        why: `Moving off ${s.node.name}. It stays offline until it lands.`,
        label: 'Open',
        on: () => a.open(s),
      };
    default:
      return { why: `Installing on ${s.node.name}.`, label: 'Open', on: () => a.open(s) };
  }
}

export function ServerList() {
  const search = useSearch({ strict: false }) as { state?: string; create?: string };
  const nav = useNavigate();
  // ?create=1 (from Home, the rail or File › New server…) opens the stepper; closing it drops the parameter
  const [creatingHere, setCreatingHere] = useState(false);
  const creating = creatingHere || search.create === '1';
  const setCreating = (o: boolean) => {
    setCreatingHere(o);
    if (!o && search.create)
      void nav({ to: '/manage/servers', search: (search.state ? { state: search.state } : {}) as never });
  };
  const { q, rows } = useFleet();
  const a = useServerActions(creating, setCreating);
  const fState = search.state ? search.state.split(',') : [];
  const setState = (v: string[]) =>
    void nav({ to: '/manage/servers', search: (v.length ? { state: v.join(',') } : {}) as never });
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [find, setFind] = useState('');
  const [fNode, setFNode] = useState<string[]>([]);
  const [fEgg, setFEgg] = useState<string[]>([]);
  const [group, setGroup] = useState<GroupBy>('none');
  const [sort, setSort] = useState<SortBy>('name');
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [per, setPer] = useState(25);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const n = find.trim().toLowerCase();
  const ready = q.isSuccess;
  const count = (b: Bucket) => rows.filter((r) => bucketOf(r) === b).length;
  const issues = rows.filter((r) => ATTENTION.has(r.st.key)).sort((x, y) => x.s.name.localeCompare(y.s.name));
  const byName = (x: Row, y: Row) => x.s.name.localeCompare(y.s.name);
  const order = (x: Row, y: Row) =>
    sort === 'memory'
      ? y.pct - x.pct || (y.used ?? -1) - (x.used ?? -1) || byName(x, y)
      : sort === 'status'
        ? STATUS_ORDER.indexOf(bucketOf(x)) - STATUS_ORDER.indexOf(bucketOf(y)) || byName(x, y)
        : byName(x, y);
  const gOrder = (x: string, y: string) =>
    group === 'status'
      ? STATUS_ORDER.indexOf(x as Bucket) - STATUS_ORDER.indexOf(y as Bucket)
      : x.localeCompare(y);
  const list = rows
    .filter(
      (r) =>
        (!bucket || bucketOf(r) === bucket) &&
        inState(r, fState) &&
        (!fNode.length || fNode.includes(r.s.node.name)) &&
        (!fEgg.length || fEgg.includes(r.s.egg.name)) &&
        matches(r.s, n),
    )
    // grouped: keep each group together across pages
    .sort((x, y) => (group === 'none' ? 0 : gOrder(groupKey(x, group), groupKey(y, group))) || order(x, y));
  const pages = Math.max(1, Math.ceil(list.length / per));
  const pg = Math.min(page, pages - 1);
  const slice = list.slice(pg * per, pg * per + per);
  const groups: [string, Row[]][] = [];
  for (const r of slice) {
    const k = groupKey(r, group);
    const last = groups[groups.length - 1];
    if (last && last[0] === k) last[1].push(r);
    else groups.push([k, [r]]);
  }
  const groupCount = group === 'none' ? 0 : new Set(list.map((r) => groupKey(r, group))).size;
  const picked = rows.filter((r) => sel.has(r.s.uuid)).map((r) => r.s);
  const clear = () => setSel(new Set());
  // Esc clears the selection (the selection bar's Kbd hint), unless a dialog or menu is open and takes it
  useEffect(() => {
    if (!sel.size) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog],[role=menu]')) setSel(new Set());
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [sel.size]);
  const toggleSel = (rs: Row[]) => {
    const on = rs.every((r) => sel.has(r.s.uuid));
    const n2 = new Set(sel);
    for (const r of rs) {
      if (on) n2.delete(r.s.uuid);
      else n2.add(r.s.uuid);
    }
    setSel(n2);
  };
  const tri = (rs: Row[]) =>
    rs.length && rs.every((r) => sel.has(r.s.uuid))
      ? true
      : rs.some((r) => sel.has(r.s.uuid))
        ? 'mixed'
        : false;
  const filtered = !!bucket || fState.length + fNode.length + fEgg.length > 0 || !!n;
  const clearAll = () => {
    setFind('');
    setBucket(null);
    setFNode([]);
    setFEgg([]);
    setState([]);
    setPage(0);
  };
  const pick = (b: Bucket | null) => {
    setBucket(b);
    setPage(0);
  };
  const dotFor = (b: Bucket) =>
    b === 'running'
      ? 'running'
      : b === 'attention'
        ? issues.some((r) => r.st.dot === 'error')
          ? 'error'
          : 'prog'
        : '';
  const facet = (values: string[], on: string[], set: (v: string[]) => void) =>
    values.map((v) => ({
      kind: 'check' as const,
      label: v,
      checked: on.includes(v),
      onCheckedChange: (c: boolean) => {
        set(c ? [...on, v] : on.filter((x) => x !== v));
        setPage(0);
      },
    }));
  const nodeNames = [...new Set(rows.map((r) => r.s.node.name))].sort();
  const eggNames = [...new Set(rows.map((r) => r.s.egg.name))].sort();
  const chips: [string, string[], () => void][] = [
    ['Status', fState.map(stateLabel), () => setState([])],
    ['Node', fNode, () => setFNode([])],
    ['Egg', fEgg, () => setFEgg([])],
  ];

  const row = (r: Row) => (
    // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
    <div
      className={sel.has(r.s.uuid) ? 'r sel' : 'r'}
      key={r.s.uuid}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,a,[role=menu]')) return;
        a.open(r.s);
      }}
    >
      <Checkbox
        label={`Select ${r.s.name}`}
        checked={sel.has(r.s.uuid)}
        onChange={(c) => {
          const n2 = new Set(sel);
          if (c) n2.add(r.s.uuid);
          else n2.delete(r.s.uuid);
          setSel(n2);
        }}
      />
      <span className="chip">
        <span className={`dot ${r.st.dot}`} />
        {r.st.label}
      </span>
      <span className="nm h0-sl-name">
        <span className="tile h0-tile28" style={{ background: `hsl(${hue(r.s.name)} 50% 50% / .22)` }}>
          {ini(r.s.name)}
        </span>
        <span className="nm">
          <Link to="/manage/servers/$id" params={{ id: r.s.uuid }} className="h0-plain" title={r.s.name}>
            <b dir="auto">{r.s.name}</b>
          </Link>
          <small className="mono">
            {r.s.uuid_short}
            {/h0rizon/i.test(r.s.egg.name) ? ' · Instances' : ''}
          </small>
        </span>
      </span>
      <span className="who x">
        <span className="ava">{ini(r.s.owner.username)}</span>
        <span className="h0-ell" title={r.s.owner.email}>
          {r.s.owner.username}
        </span>
      </span>
      <span className="nm x">
        <span className="h0-ell" title={r.s.node.name}>
          {r.s.node.name}
        </span>
        <small className="h0-ell" title={r.s.egg.name}>
          {r.s.egg.name}
        </small>
      </span>
      <span className="mono x h0-ell h0-sl-addr" title={address(r.s)}>
        {address(r.s)}
      </span>
      <span className="x">
        <span className={mtrClass(r.pct)} style={{ ['--v' as string]: `${r.pct}%` }}>
          <i />
          {memText(r)}
        </span>
      </span>
      <span className="acts">
        <Menu trigger={<IconButton icon="dots" label={`Actions for ${r.s.name}`} />} items={a.menu(r.s)} />
      </span>
    </div>
  );

  return (
    <div className="adm2 h0-sl">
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
            Servers <small>{ready ? rows.length : '—'}</small>
          </h2>
          <p>What needs you first, then every server on every node.</p>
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
          </>
        ) : null}
      </div>

      <div className="h0-sl-hb" data-filtered={bucket ? '' : undefined}>
        <div className="h0-sl-bar" aria-hidden="true">
          {ready
            ? BUCKETS.map((b) =>
                count(b) ? (
                  <i
                    key={b}
                    className={`h0-sl-${b}${dotFor(b) === 'prog' ? ' prog' : ''}`}
                    data-on={bucket === b ? '' : undefined}
                    style={{ flexGrow: count(b) }}
                  />
                ) : null,
              )
            : null}
        </div>
        <div className="h0-sl-legend" role="radiogroup" aria-label="Show">
          {([null, ...BUCKETS] as (Bucket | null)[]).map((b) => (
            <button
              key={b ?? 'all'}
              type="button"
              role="radio"
              aria-checked={bucket === b}
              data-on={bucket === b ? '' : undefined}
              disabled={!ready}
              onClick={() => pick(bucket === b ? null : b)}
            >
              {b ? <span className={`dot ${dotFor(b)}`} /> : null}
              {b ? BUCKET_LABEL[b] : 'All'}
              <b>{ready ? (b ? count(b) : rows.length) : '—'}</b>
              {b && ready && rows.length ? (
                <small>{Math.round((count(b) / rows.length) * 100)}%</small>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {!filtered && issues.length ? (
        <section className="acard h0-sl-need" aria-labelledby="h0-sl-need-h">
          <div className="acard-h">
            <h3 id="h0-sl-need-h">Needs you</h3>
            <small>{issues.length}</small>
            <span className="grow" />
            <Button variant="ghost" size="sm" onClick={() => pick('attention')}>
              Show only these
            </Button>
          </div>
          {issues.slice(0, 5).map((r) => {
            const f = fix(r, a);
            return (
              <div className="h0-sl-nr" key={r.s.uuid}>
                <span className={`dot ${r.st.dot}`} />
                <span className="h0-sl-nt">
                  <Link
                    to="/manage/servers/$id"
                    params={{ id: r.s.uuid }}
                    className="h0-plain"
                    title={r.s.name}
                  >
                    <b dir="auto">{r.s.name}</b>
                  </Link>
                  <span title={`${r.st.label} · ${f.why}`}>
                    {r.st.label} · {f.why}
                  </span>
                </span>
                <Button variant="outline" size="sm" onClick={f.on}>
                  {f.label}
                </Button>
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${r.s.name}`} />}
                  items={a.menu(r.s)}
                />
              </div>
            );
          })}
          {issues.length > 5 ? (
            <button type="button" className="h0-sl-more" onClick={() => pick('attention')}>
              {issues.length - 5} more
              <Icon name="chevr" size={14} />
            </button>
          ) : null}
        </section>
      ) : null}

      <div className="atool h0-sl-tool">
        <div className="spill" style={{ width: 280 }}>
          <Icon name="search" size={14} />
          <input
            placeholder="Name, id, owner, node, egg or IP"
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
          .map(([k, v, clearChip]) => (
            <span className="fchip" key={k}>
              <span className="fk">{k}</span>
              {v.join(', ')}
              <button type="button" aria-label={`Remove ${k.toLowerCase()} filter`} onClick={clearChip}>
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
            ...facet(nodeNames, fNode, setFNode),
            ...(eggNames.length > 1
              ? ([
                  { kind: 'separator' },
                  { kind: 'label', label: 'Egg' },
                  ...facet(eggNames, fEgg, setFEgg),
                ] as never[])
              : []),
          ]}
        />
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={clearAll}>
            Clear
          </Button>
        ) : null}
        <span className="grow" />
        <span className="h0-sl-ctl">
          <span>Group</span>
          <Select
            label="Group by"
            value={group}
            onChange={(v) => {
              setGroup(v as GroupBy);
              setShut(new Set());
              setPage(0);
            }}
            options={[
              { value: 'none', label: 'None' },
              { value: 'status', label: 'Status' },
              { value: 'node', label: 'Node' },
              { value: 'location', label: 'Location' },
              { value: 'egg', label: 'Egg' },
              { value: 'owner', label: 'Owner' },
            ]}
          />
        </span>
        <span className="h0-sl-ctl">
          <span>Sort</span>
          <Select
            label="Sort by"
            value={sort}
            onChange={(v) => setSort(v as SortBy)}
            options={[
              { value: 'name', label: 'Name' },
              { value: 'memory', label: 'Memory use' },
              { value: 'status', label: 'Status' },
            ]}
          />
        </span>
      </div>

      <div className="acard atb h0-sl-tb">
        <div className="r h">
          <Checkbox label="Select all" checked={tri(slice)} onChange={() => toggleSel(slice)} />
          <span>Status</span>
          <span>{sort === 'name' ? 'Name ↑' : 'Name'}</span>
          <span className="x">Owner</span>
          <span className="x">Node · egg</span>
          <span className="x h0-sl-addr">Address</span>
          <span className="x">{sort === 'memory' ? 'Memory ↓' : 'Memory'}</span>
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
        ) : !rows.length ? (
          <div className="erow">
            <b>No servers yet</b>
            {canAdmin('servers.create')
              ? 'Create one to get started.'
              : 'Servers appear here once they’re created.'}
          </div>
        ) : !list.length ? (
          <div className="erow">
            <b>{bucket === 'attention' && !n ? 'Nothing needs you' : 'No results for these filters'}</b>
            {bucket === 'attention' && !n
              ? 'Every server is running or stopped normally.'
              : 'Clear the filters to see every server.'}
          </div>
        ) : group === 'none' ? (
          slice.map(row)
        ) : (
          groups.map(([k, rs]) => (
            <Fragment key={k}>
              <div className="h0-sl-grp">
                <Checkbox
                  label={`Select every server in ${groupTitle(k, group)}`}
                  checked={tri(rs)}
                  onChange={() => toggleSel(rs)}
                />
                <button
                  type="button"
                  className="h0-sl-gt"
                  aria-expanded={!shut.has(k)}
                  onClick={() => {
                    const s2 = new Set(shut);
                    if (s2.has(k)) s2.delete(k);
                    else s2.add(k);
                    setShut(s2);
                  }}
                >
                  <Icon name="chev" size={14} />
                  {group === 'status' ? <span className={`dot ${dotFor(k as Bucket)}`} /> : null}
                  <b className="h0-ell" dir="auto">
                    {groupTitle(k, group)}
                  </b>
                  <small>{rs.length}</small>
                </button>
                {group !== 'status' ? (
                  <small className="h0-sl-mute">{rs.filter((r) => r.live).length} running</small>
                ) : null}
                {group === 'node' && rs[0] ? (
                  <Link className="lnk h0-sl-gl" to="/manage/nodes/$id" params={{ id: rs[0].s.node.uuid }}>
                    Node page
                  </Link>
                ) : null}
              </div>
              <div className="h0-sl-gb" data-open={shut.has(k) ? undefined : ''}>
                <div>{rs.map(row)}</div>
              </div>
            </Fragment>
          ))
        )}
        {ready && list.length ? (
          <div className="pgft">
            <span>
              Showing {pg * per + 1}–{Math.min(list.length, pg * per + per)} of {list.length}
              {groupCount ? ` in ${plural(groupCount, 'group', 'groups')}` : ''}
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
            <IconButton
              icon="arrl"
              label="Previous page"
              disabled={pg === 0}
              onClick={() => setPage(pg - 1)}
            />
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
        ) : null}
      </div>

      {picked.length ? (
        <div className="selpop" role="toolbar" aria-label={`${picked.length} selected`}>
          <span className="cnt">
            {picked.length} selected
            <IconButton icon="x" label="Clear selection" onClick={clear} />
          </span>
          <span className="sep" />
          <Menu
            trigger={
              <Button aria-label="Power" variant="ghost" icon="play">
                <span className="lbl">Power</span>
                <Icon name="chev" size={12} />
              </Button>
            }
            items={a.bulkPower(picked, clear)}
          />
          {canAdmin('servers.update') ? (
            <>
              <Button
                aria-label="Suspend"
                variant="ghost"
                icon="lock"
                onClick={() => a.ask('suspend', picked, clear)}
              >
                <span className="lbl">Suspend</span>
              </Button>
              <Button
                aria-label="Transfer"
                variant="ghost"
                icon="arrr"
                onClick={() => a.transfer(picked, clear)}
              >
                <span className="lbl">Transfer</span>
              </Button>
              {picked.some((x) => !cannotMove(x)) ? (
                <Button
                  aria-label="Move to H0rizon"
                  variant="ghost"
                  icon="layers"
                  onClick={() => a.moveToH0(picked, clear)}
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
                onClick={() => a.ask('delete', picked, clear)}
              >
                <Icon name="trash" size={14} />
                <span className="lbl">Delete</span>
              </button>
            </>
          ) : null}
          <Kbd keys={['Esc']} />
        </div>
      ) : null}
      {a.dialogs}
    </div>
  );
}

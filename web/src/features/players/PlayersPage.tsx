// Players (design system Players): who is online, the whitelist, operators, bans and everyone the server has seen,
// with a detail card for the selected player. Lists are the server's own files (whitelist.json, ops.json,
// banned-players.json, usercache.json) under the game root; play time and first join come from
// `<world>/stats/<uuid>.json`; who is online from the extension's status check and the console's join lines.
// Changes go through console commands while the server runs (it rewrites its files) and through file edits while
// it is stopped (UUIDs from the extension's Mojang lookup).

import { parseAnsi } from '@h0/core/ansi';
import type { ApiServer } from '@h0/core/api/types';
import { uptime } from '@h0/core/format';
import { at } from '@h0/core/minecraft/gameRoot';
import {
  bannedPlayersSchema,
  cmd,
  isValidName,
  knownPlayers,
  opsSchema,
  PLAYER_FILES,
  parseList,
  sanitizeReason,
  serializeList,
  usercacheSchema,
  whitelistSchema,
  withoutName,
} from '@h0/core/minecraft/players';
import { parseProperties, toRecord } from '@h0/core/minecraft/properties';
import { namesFromImport, parseStats, playedText } from '@h0/core/minecraft/stats';
import { can } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Head,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  RichDialog,
  SearchPill,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { lookupProfile, useMinecraftStatus } from '@/api/h0rizon';
import { fileListQuery } from '@/features/files/queries';
import { atToday, joinTimes } from '@/features/server/logFacts';
import { readText, useGameRoot, useServer, writeText } from '@/features/server/queries';
import { LockBanner, useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Announcements } from '@/shell/Announcements';

type Tab = 'online' | 'whitelist' | 'ops' | 'banned' | 'everyone';
interface Row {
  name: string;
  uuid: string;
  online: boolean;
  op: number | null;
  banned: { reason?: string; source?: string; created?: string } | null;
  whitelisted: boolean;
  seen: Date | null;
}

const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

export function PlayersPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="ov" aria-busy="true" />;
  return <Players s={server.data} />;
}

function useServerFile<T>(s: ApiServer, root: string | null, file: string, parse: (t: string | null) => T) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'mc', root, file],
    queryFn: async () => parse(await readText(s.uuid_short, at(root ?? '/', file.replace(/^\//, '')))),
    enabled: root !== null && can(s, 'files.read-content') && !s.is_suspended,
    staleTime: 15_000,
    retry: false,
  });
}

function Players({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const { root } = useGameRoot(s);
  const store = useServerStore();
  const power = useConsole(store, (x) => x.power);
  const conn = useConsole(store, (x) => x.conn);
  const socket = useConsole(store, (x) => x.socket);
  const lines = useConsole(store, (x) => x.lines);
  const running = power === 'running';
  const live = running && conn === 'live' && can(s, 'control.console');
  const mc = useMinecraftStatus(id, running);
  const safe =
    <T,>(schema: Parameters<typeof parseList<T>>[0]) =>
    (t: string | null) => {
      try {
        return parseList<T>(schema, t);
      } catch {
        return [] as T[];
      }
    };
  const wl = useServerFile(s, root, PLAYER_FILES.whitelist, safe(whitelistSchema));
  const ops = useServerFile(s, root, PLAYER_FILES.ops, safe(opsSchema));
  const bans = useServerFile(s, root, PLAYER_FILES.banned, safe(bannedPlayersSchema));
  const cache = useServerFile(s, root, '/usercache.json', safe(usercacheSchema));
  const props = useServerFile(s, root, '/server.properties', (t) => (t ? toRecord(parseProperties(t)) : {}));
  const level = props.data?.['level-name'] || 'world';
  const whitelistOn = props.data?.['white-list'] === 'true';
  const statsDir = useQuery({
    ...fileListQuery(id, at(root ?? '/', `${level}/stats`)),
    enabled: root !== null && can(s, 'files.read') && !!props.data,
  });
  const [tab, setTab] = useState<Tab>('online');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState<null | 'whitelist' | 'op'>(null);
  const [ban, setBan] = useState<Row | null>(null);
  const [msg, setMsg] = useState<Row | null>(null);
  const [tp, setTp] = useState<Row | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const plain = useMemo(
    () =>
      lines
        .filter((l) => !l.kind)
        .map((l) =>
          parseAnsi(l.text)
            .map((x) => x.text)
            .join(''),
        ),
    [lines],
  );
  const joined = useMemo(() => joinTimes(plain), [plain]);

  // every player the server knows, merged by name
  const rows = useMemo(() => {
    const m = new Map<string, Row>();
    const get = (name: string, uuid = '') => {
      const k = name.toLowerCase();
      let r = m.get(k);
      if (!r) {
        r = { name, uuid, online: false, op: null, banned: null, whitelisted: false, seen: null };
        m.set(k, r);
      }
      if (!r.uuid && uuid) r.uuid = uuid;
      return r;
    };
    for (const p of knownPlayers(cache.data)) get(p.name, p.uuid).seen = p.seen;
    for (const p of wl.data ?? []) get(p.name, p.uuid).whitelisted = true;
    for (const p of ops.data ?? []) get(p.name, p.uuid).op = (p as { level?: number }).level ?? 4;
    for (const p of bans.data ?? [])
      get(p.name, p.uuid).banned = { reason: p.reason, source: p.source, created: p.created };
    for (const p of running && mc.data?.reachable ? (mc.data.sample ?? []) : []) {
      const r = get(p.name, p.id);
      r.online = true;
      r.seen = new Date();
    }
    return [...m.values()];
  }, [cache.data, wl.data, ops.data, bans.data, running, mc.data]);

  const lists: Record<Tab, Row[]> = {
    online: rows.filter((r) => r.online),
    whitelist: rows.filter((r) => r.whitelisted),
    ops: rows.filter((r) => r.op !== null),
    banned: rows.filter((r) => r.banned),
    everyone: rows,
  };
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = lists[tab].filter((r) =>
    words.every((w) => r.name.toLowerCase().includes(w) || r.uuid.includes(w)),
  );

  // play time for the rows on screen (one stats file each, cached)
  const statFiles = new Map((statsDir.data?.entries ?? []).map((e) => [e.name.replace(/\.json$/, ''), e]));
  const stats = useQueries({
    queries: shown.slice(0, 60).map((r) => ({
      queryKey: ['server', id, 'files', 'mc', 'stats', level, r.uuid],
      queryFn: async () => parseStats(await readText(id, at(root ?? '/', `${level}/stats/${r.uuid}.json`))),
      enabled: !!r.uuid && statFiles.has(r.uuid) && can(s, 'files.read-content'),
      staleTime: 60_000,
      retry: false,
    })),
  });
  const playedOf = (r: Row) => stats[shown.indexOf(r)]?.data?.played ?? null;
  // Played ↓ (README table): most played first; unknown play time last, then by name
  const sorted = [...shown].sort(
    (a, b) => (playedOf(b) ?? -1) - (playedOf(a) ?? -1) || a.name.localeCompare(b.name),
  );
  const selected = rows.find((r) => r.name === sel) ?? lists[tab][0] ?? null;

  /* ---------- actions ---------- */
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id, 'files', 'mc'] });
  const send = (c: string) => {
    if (!socket?.send('send command', c)) throw new Error('The console isn’t connected.');
  };
  const writeList = async (file: string, update: (list: unknown[]) => unknown[]) => {
    const path = at(root ?? '/', file.replace(/^\//, ''));
    let list: unknown[] = [];
    try {
      list = JSON.parse((await readText(id, path)) || '[]') as unknown[];
    } catch {
      list = [];
    }
    await writeText(id, path, serializeList(update(list)));
  };
  const canChange = live || can(s, 'files.create');
  const act = async (fn: () => Promise<void> | void, ok: string) => {
    try {
      await fn();
      toast({ title: ok, tone: 'ok' });
      // the server writes its file a moment after a command
      setTimeout(() => void refresh(), live ? 1500 : 0);
    } catch (e) {
      fail('That didn’t work')(e);
    }
  };
  const profile = async (name: string) => {
    const p = await lookupProfile(name);
    if (!p) throw new Error(`There is no Minecraft account called ${name}.`);
    return p;
  };
  const whitelistAdd = (names: string[]) =>
    act(
      async () => {
        if (live) for (const n of names) send(cmd.whitelistAdd(n));
        else {
          const profs = await Promise.all(names.map(profile));
          await writeList(PLAYER_FILES.whitelist, (l) => [
            ...(l as { name: string }[]).filter(
              (x) => !profs.some((p) => p.name.toLowerCase() === x.name?.toLowerCase()),
            ),
            ...profs.map((p) => ({ uuid: p.uuid, name: p.name })),
          ]);
        }
      },
      names.length === 1 ? `${names[0]} can join` : `Added ${names.length} players to the whitelist`,
    );
  const whitelistRemove = (r: Row) =>
    act(async () => {
      if (live) send(cmd.whitelistRemove(r.name));
      else await writeList(PLAYER_FILES.whitelist, (l) => withoutName(l as { name: string }[], r.name));
    }, `${r.name} left the whitelist`);
  const op = (name: string) =>
    act(async () => {
      if (live) send(cmd.op(name));
      else {
        const p = await profile(name);
        await writeList(PLAYER_FILES.ops, (l) => [
          ...withoutName(l as { name: string }[], p.name),
          { uuid: p.uuid, name: p.name, level: 4, bypassesPlayerLimit: false },
        ]);
      }
    }, `${name} is an operator`);
  const deop = (r: Row) =>
    act(async () => {
      if (live) send(cmd.deop(r.name));
      else await writeList(PLAYER_FILES.ops, (l) => withoutName(l as { name: string }[], r.name));
    }, `${r.name} is no longer an operator`);
  const pardon = (r: Row) =>
    act(async () => {
      if (live) send(cmd.pardon(r.name));
      else await writeList(PLAYER_FILES.banned, (l) => withoutName(l as { name: string }[], r.name));
    }, `${r.name} is unbanned`);
  const doBan = (r: Row, reason: string) =>
    act(async () => {
      if (live) send(cmd.ban(r.name, reason));
      else {
        const uuid = r.uuid || (await profile(r.name)).uuid;
        const now = new Date()
          .toISOString()
          .replace('T', ' ')
          .replace(/\.\d+Z$/, ' +0000');
        await writeList(PLAYER_FILES.banned, (l) => [
          ...withoutName(l as { name: string }[], r.name),
          {
            uuid,
            name: r.name,
            created: now,
            source: 'H0rizon panel',
            expires: 'forever',
            reason: sanitizeReason(reason) || 'Banned by an operator.',
          },
        ]);
      }
    }, `${r.name} is banned`);
  const kick = (r: Row) => act(() => send(cmd.kick(r.name)), `${r.name} was kicked`);

  const rowMenu = (r: Row): MenuEntry[] => {
    const m: MenuEntry[] = [];
    if (!canChange) return m;
    if (r.online && live) {
      m.push({ label: 'Message', icon: 'at', onSelect: () => setMsg(r) });
      m.push({ label: 'Teleport', icon: 'arrr', onSelect: () => setTp(r) });
    }
    m.push(
      r.whitelisted
        ? { label: 'Remove from whitelist', icon: 'minus', onSelect: () => void whitelistRemove(r) }
        : { label: 'Add to whitelist', icon: 'plus', onSelect: () => void whitelistAdd([r.name]) },
      r.op !== null
        ? { label: 'Remove op', icon: 'shield', onSelect: () => void deop(r) }
        : { label: 'Make operator', icon: 'shield', onSelect: () => void op(r.name) },
    );
    if (r.online && live)
      m.push({ kind: 'separator' }, { label: 'Kick', icon: 'out', onSelect: () => void kick(r) });
    m.push(
      r.banned
        ? { label: 'Unban', icon: 'check', onSelect: () => void pardon(r) }
        : { label: 'Ban…', icon: 'x', danger: true, onSelect: () => setBan(r) },
    );
    return m;
  };

  const n = mc.data?.players_online ?? lists.online.length;
  const max = mc.data?.players_max ?? (Number(props.data?.['max-players']) || 0);
  const offlineTab = tab !== 'online';
  const loading = (wl.isPending || cache.isPending) && root !== null && can(s, 'files.read-content');

  return (
    <div className="ov">
      <div className="pgh">
        <div className="grow">
          <h2>Players</h2>
          <p>
            {running ? `${n} of ${max || '?'} online` : 'The server is stopped'} · whitelist{' '}
            {whitelistOn ? 'on' : 'off'} · offline players keep their data
          </p>
        </div>
        {canChange ? (
          <>
            <Button variant="outline" icon="upload" onClick={() => picker.current?.click()}>
              Import list
            </Button>
            <input
              ref={picker}
              type="file"
              accept=".json,.txt,.csv,text/plain,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const names = namesFromImport(await f.text());
                if (!names.length)
                  return toast({ title: 'No player names found in that file', tone: 'error' });
                void whitelistAdd(names);
              }}
            />
            <Button variant="primary" icon="plus" onClick={() => setAdding('whitelist')}>
              Add to whitelist
            </Button>
          </>
        ) : null}
      </div>
      <Announcements server={s.uuid} />
      <LockBanner s={s} />
      <div className="ex" style={{ gap: 10, flexWrap: 'wrap' }}>
        <div className="tl" role="tablist" aria-label="Players">
          {(
            [
              ['online', 'Online'],
              ['whitelist', 'Whitelist'],
              ['ops', 'Operators'],
              ['banned', 'Banned'],
              ['everyone', 'Everyone'],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? 'on' : undefined}
              onClick={() => {
                setTab(k);
                setSel(null);
              }}
            >
              {label} <small>{lists[k].length}</small>
            </button>
          ))}
        </div>
        <span className="grow" />
        <SearchPill
          label="Search players"
          placeholder="Name or UUID"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 260 }}
        />
      </div>
      <div className="two2">
        <div>
          <div
            className="acard atb"
            role="tabpanel"
            style={{ ['--cols' as string]: 'minmax(0,1.7fr) minmax(0,1fr) 100px 110px 80px 32px' }}
          >
            <div className="r h">
              <span>Player</span>
              <span className="x">{offlineTab ? 'Last seen' : 'Session'}</span>
              <span className="x">{offlineTab ? 'Added by' : 'Ping'}</span>
              <span className="x">World</span>
              <span className="x" style={{ textAlign: 'end' }}>
                Played ↓
              </span>
              <span />
            </div>
            {loading ? (
              [0, 1, 2].map((i) => (
                <div key={i} className="r">
                  <Skeleton w="60%" h={14} />
                </div>
              ))
            ) : shown.length === 0 ? (
              <div className="h0-fm-empty">
                <EmptyState icon="users" title={emptyTitle(tab, running, q)} small />
              </div>
            ) : (
              sorted.map((r) => {
                const t = joined.get(r.name);
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the row's name button selects it by keyboard
                  // biome-ignore lint/a11y/noStaticElementInteractions: as above
                  <div
                    key={r.name}
                    className={selected?.name === r.name ? 'r sel' : 'r'}
                    onClick={() => setSel(r.name)}
                  >
                    <span className="who2">
                      <Head name={r.name} size={28} />
                      <span style={{ minWidth: 0 }}>
                        <b>
                          <button type="button" className="h0-rowbtn" onClick={() => setSel(r.name)}>
                            {r.name}
                          </button>
                          {r.op !== null ? <span className="chip">op</span> : null}
                        </b>
                        <small>{r.uuid || 'UUID not known yet'}</small>
                      </span>
                    </span>
                    <span className="x mute">
                      {offlineTab
                        ? r.online
                          ? 'Online now'
                          : r.seen
                            ? ago(r.seen.toISOString())
                            : '—'
                        : t != null
                          ? `Online ${uptime(Date.now() - atToday(t).getTime())}`
                          : 'Online'}
                    </span>
                    <span className="x mute">{offlineTab ? (r.banned?.source ?? '—') : '—'}</span>
                    <span className="x mute">—</span>
                    <span className="x" style={{ textAlign: 'end' }}>
                      {playedText(playedOf(r))}
                    </span>
                    <span className="acts">
                      {rowMenu(r).length ? (
                        <Menu
                          trigger={<IconButton icon="dots" label={`Actions for ${r.name}`} />}
                          items={rowMenu(r)}
                        />
                      ) : null}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          {whitelistOn ? (
            <Alert tone="info" icon="shield" title="Whitelist is on">
              Only the {lists.whitelist.length} players on the whitelist can join. Turn it off in Properties
              to open the server.
            </Alert>
          ) : null}
        </div>
        <div>
          {selected ? (
            <PlayerCard
              s={s}
              r={selected}
              played={playedOf(selected) ?? null}
              firstJoined={statFiles.get(selected.uuid)?.created ?? null}
              live={live}
              canChange={canChange}
              onMessage={() => setMsg(selected)}
              onTeleport={() => setTp(selected)}
              onOp={() => (selected.op !== null ? void deop(selected) : void op(selected.name))}
              onKick={() => void kick(selected)}
              onBan={() => (selected.banned ? void pardon(selected) : setBan(selected))}
            />
          ) : (
            <div className="card pcard">
              <EmptyState icon="users" title="Pick a player" small>
                Their details and quick actions show here.
              </EmptyState>
            </div>
          )}
        </div>
      </div>

      <AddDialog
        mode={adding}
        onClose={() => setAdding(null)}
        onAdd={async (name) => {
          if (adding === 'op') await op(name);
          else await whitelistAdd([name]);
          setAdding(null);
        }}
      />
      <BanDialog r={ban} onClose={() => setBan(null)} onBan={(r, reason) => void doBan(r, reason)} />
      <CommandDialog
        open={!!msg}
        title={`Message ${msg?.name ?? ''}`}
        label="Message"
        placeholder="Server restarts in 5 minutes"
        onClose={() => setMsg(null)}
        onSend={(v) => {
          if (msg)
            void act(() => send(`minecraft:tell ${msg.name} ${sanitizeReason(v)}`), `Sent to ${msg.name}`);
          setMsg(null);
        }}
      />
      <CommandDialog
        open={!!tp}
        title={`Teleport ${tp?.name ?? ''}`}
        label="To a player or x y z"
        placeholder="Alex_02 or 0 70 0"
        onClose={() => setTp(null)}
        onSend={(v) => {
          const target = v.trim();
          const ok = isValidName(target) || /^(~?-?\d+(\.\d+)?\s+){2}~?-?\d+(\.\d+)?$/.test(target);
          if (!tp) return;
          if (!ok) return toast({ title: 'Enter a player name or three coordinates', tone: 'error' });
          void act(() => send(`minecraft:tp ${tp.name} ${target}`), `Teleported ${tp.name}`);
          setTp(null);
        }}
      />
    </div>
  );
}

function emptyTitle(tab: Tab, running: boolean, q: string) {
  if (q) return 'Nobody matches';
  if (tab === 'online')
    return running ? 'Nobody is online right now' : 'Start the server to see who’s online';
  if (tab === 'whitelist') return 'The whitelist is empty';
  if (tab === 'ops') return 'No operators yet';
  if (tab === 'banned') return 'Nobody is banned';
  return 'Nobody has joined yet';
}

function PlayerCard({
  s,
  r,
  played,
  firstJoined,
  live,
  canChange,
  onMessage,
  onTeleport,
  onOp,
  onKick,
  onBan,
}: {
  s: ApiServer;
  r: Row;
  played: number | null;
  firstJoined: string | null;
  live: boolean;
  canChange: boolean;
  onMessage: () => void;
  onTeleport: () => void;
  onOp: () => void;
  onKick: () => void;
  onBan: () => void;
}) {
  void s;
  return (
    <div className="card pcard">
      <div className="who">
        <Head name={r.name} size={48} />
        <div>
          <b>{r.name}</b>
          <small>{r.op !== null ? `Operator · level ${r.op}` : r.banned ? 'Banned' : 'Player'}</small>
        </div>
        <span className="grow" />
        <span className="chip">
          <span className={`dot ${r.online ? 'running' : r.banned ? 'error' : ''}`} />
          {r.online ? 'Online' : r.banned ? 'Banned' : 'Offline'}
        </span>
      </div>
      <dl>
        <dt>First joined</dt>
        <dd>
          {firstJoined
            ? new Date(firstJoined).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })
            : '—'}
        </dd>
        <dt>Played</dt>
        <dd>{playedText(played)}</dd>
        <dt>{r.online ? 'Status' : 'Last seen'}</dt>
        <dd>{r.online ? 'Online now' : r.seen ? ago(r.seen.toISOString()) : '—'}</dd>
        {r.banned ? (
          <>
            <dt>Ban reason</dt>
            <dd>{r.banned.reason || '—'}</dd>
          </>
        ) : null}
      </dl>
      {canChange ? (
        <>
          <div className="pacts">
            {r.online && live ? (
              <>
                <Button variant="outline" icon="at" onClick={onMessage}>
                  Message
                </Button>
                <Button variant="outline" icon="arrr" onClick={onTeleport}>
                  Teleport
                </Button>
              </>
            ) : null}
            <Button variant="outline" icon="shield" onClick={onOp}>
              {r.op !== null ? 'Remove op' : 'Make operator'}
            </Button>
          </div>
          <div style={{ display: 'flex', gap: 8, borderTop: '1px solid var(--w1)', paddingTop: 12 }}>
            {r.online && live ? (
              <Button variant="ghost" icon="out" onClick={onKick}>
                Kick
              </Button>
            ) : null}
            <span className="grow" />
            <Button
              variant="ghost"
              className={r.banned ? undefined : 'dng'}
              icon={r.banned ? 'check' : 'x'}
              onClick={onBan}
            >
              {r.banned ? 'Unban' : 'Ban…'}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function AddDialog({
  mode,
  onClose,
  onAdd,
}: {
  mode: null | 'whitelist' | 'op';
  onClose: () => void;
  onAdd: (name: string) => Promise<void>;
}) {
  const [v, setV] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <RichDialog
      open={mode !== null}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          setV('');
          setErr(null);
        }
      }}
      title={mode === 'op' ? 'Make operator' : 'Add to whitelist'}
      icon={mode === 'op' ? 'shield' : 'plus'}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="h0-add-player" busy={busy}>
            Add
          </Button>
        </>
      }
    >
      <form
        id="h0-add-player"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!isValidName(v.trim())) return setErr('Minecraft names are 3–16 letters, numbers or _.');
          setBusy(true);
          await onAdd(v.trim());
          setBusy(false);
          setV('');
        }}
      >
        <Field label="Player name" error={err ?? undefined} hint="Runs /whitelist add when the server is on">
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              lead="at"
              mono
              autoFocus
              value={v}
              invalid={!!err}
              placeholder="Steve"
              onChange={(e) => {
                setV(e.target.value);
                setErr(null);
              }}
            />
          )}
        </Field>
      </form>
    </RichDialog>
  );
}

function BanDialog({
  r,
  onClose,
  onBan,
}: {
  r: Row | null;
  onClose: () => void;
  onBan: (r: Row, reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      open={!!r}
      onOpenChange={(o) => !o && onClose()}
      title={`Ban ${r?.name ?? ''}?`}
      description="They’re removed from the server and can’t join again until someone unbans them."
      icon="x"
      tone="bad"
      confirmLabel="Ban"
      onConfirm={() => {
        if (r) onBan(r, reason);
        setReason('');
        onClose();
      }}
    >
      <Field label="Reason" hint="Shown to the player">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={reason}
            placeholder="Griefing spawn"
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}

function CommandDialog({
  open,
  title,
  label,
  placeholder,
  onClose,
  onSend,
}: {
  open: boolean;
  title: string;
  label: string;
  placeholder: string;
  onClose: () => void;
  onSend: (v: string) => void;
}) {
  const [v, setV] = useState('');
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      icon="at"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="h0-cmd-dlg" disabled={!v.trim()}>
            Send
          </Button>
        </>
      }
    >
      <form
        id="h0-cmd-dlg"
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.trim()) return;
          onSend(v);
          setV('');
        }}
      >
        <Field label={label}>
          {({ id }) => (
            <Input
              id={id}
              autoFocus
              value={v}
              placeholder={placeholder}
              onChange={(e) => setV(e.target.value)}
            />
          )}
        </Field>
      </form>
    </RichDialog>
  );
}

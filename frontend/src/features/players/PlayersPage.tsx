import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type * as z from 'zod/mini';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { derivedKey, fileApi, rawContentKey } from '@/features/files/api';
import { at, NoActiveInstance, useGameRoot } from '@/features/instances/gameRoot';
import { useConsole } from '@/features/servers/socket';
import { ApiError } from '@/lib/api/client';
import { lookupProfile, useExtensionAvailable } from '@/lib/api/h0rizon';
import { useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { tileColor } from '@/lib/hue';
import {
  bannedIpsSchema,
  bannedPlayersSchema,
  cmd,
  fromUsercache,
  isValidIp,
  isValidName,
  knownPlayers,
  opsSchema,
  PLAYER_FILES,
  parseList,
  serializeList,
  USERCACHE,
  usercacheSchema,
  whitelistSchema,
  withoutName,
} from '@/lib/minecraft/players';
import { parseProperties, toRecord } from '@/lib/minecraft/properties';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { useOnlinePlayers } from './useOnlinePlayers';

type Tab = 'online' | 'whitelist' | 'banned' | 'ops' | 'known';

async function readOrNull(id: string, file: string): Promise<string | null> {
  try {
    return await fileApi.read(id, file);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

function usePlayerFile<T>(id: string, file: string, schema: z.ZodMiniType<T[]>, enabled: boolean) {
  return useQuery({
    queryKey: derivedKey(id, 'players', file),
    queryFn: async () => parseList(schema, await readOrNull(id, file)),
    enabled,
    retry: false,
  });
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      className="tile"
      style={{ width: 28, height: 28, borderRadius: 8, fontSize: 11, background: tileColor(name) }}
      aria-hidden
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

const nameRule = (v: string) => (isValidName(v.trim()) ? null : '3–16 letters, numbers or underscores.');

export function PlayersPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  // player lists live next to the game: `/` or the active instance's folder (features/instances/gameRoot.tsx)
  const game = useGameRoot(server.data);
  if (server.isPending)
    return (
      <Loading label="Loading players">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={240} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (server.data.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Player management is locked until it is unsuspended.</span>
      </div>
    );
  if (!can(server.data, 'files.read-content'))
    return <EmptyState>You don't have permission to view players on this server.</EmptyState>;
  if (game.pending) return <Skeleton h={240} r={14} />;
  if (game.error) return <ErrorState error={game.error} />;
  if (!game.root) return <NoActiveInstance serverId={id} />;
  return <Players server={server.data} root={game.root} />;
}

function Players({ server, root }: { server: ApiServer; root: string }) {
  const files = useMemo(
    () =>
      Object.fromEntries(Object.entries(PLAYER_FILES).map(([k, v]) => [k, at(root, v)])) as Record<
        keyof typeof PLAYER_FILES,
        string
      >,
    [root],
  );
  const propsFile = at(root, 'server.properties');
  const redact = useRedact((x) => x.on);
  const id = server.uuid;
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('online');
  const res = useResources(id);
  const sock = useConsole((s) => s.socket);
  const conn = useConsole((s) => s.conn);
  const wsPower = useConsole((s) => s.power);
  const state = wsPower ?? res.data?.state;
  const running = state === 'running';
  const live = running && conn === 'live';
  const canCmd = can(server, 'control.console');
  const canEdit = can(server, 'files.create'); // JSON edits use files/write, which needs files.create
  const ext = useExtensionAvailable();
  /** Stopped + H0rizon extension: look up the UUID ourselves and edit the JSON file. */
  const usercache = usePlayerFile(
    id,
    at(root, USERCACHE),
    usercacheSchema,
    canEdit || (tab === 'known' && can(server, 'files.read-content')),
  );
  /** Stopped: names from usercache.json (players who joined before) or, with the extension, any Mojang account. */
  const offlineAdds = !running && canEdit && (ext.data === true || (usercache.data?.length ?? 0) > 0);

  const online = useOnlinePlayers(tab === 'online' && canCmd);
  const whitelist = usePlayerFile(id, files.whitelist, whitelistSchema, true);
  const ops = usePlayerFile(id, files.ops, opsSchema, true);
  const banned = usePlayerFile(id, files.banned, bannedPlayersSchema, true);
  const bannedIps = usePlayerFile(id, files.bannedIps, bannedIpsSchema, true);
  const props = useQuery({
    queryKey: derivedKey(id, 'properties-record', propsFile),
    queryFn: async () => {
      const t = await readOrNull(id, propsFile);
      return t == null ? null : toRecord(parseProperties(t));
    },
    retry: false,
  });
  const whitelistOn = props.data?.['white-list'] === 'true';

  const refetchLists = () => {
    for (const f of Object.values(files)) {
      void qc.invalidateQueries({ queryKey: derivedKey(id, 'players', f) });
      void qc.invalidateQueries({ queryKey: rawContentKey(id, f) });
    }
    void qc.invalidateQueries({ queryKey: derivedKey(id, 'properties-record', propsFile) });
    void qc.invalidateQueries({ queryKey: rawContentKey(id, propsFile) });
  };

  /** Running: console command (instant, server keeps files consistent). */
  const run = (build: string | (() => string), ok: string) => {
    if (!live || !sock) return toastError('The server must be running to do that.');
    let command: string;
    try {
      // cmd.* refuses names that could inject commands (e.g. Floodgate ".Name" entries): say so
      command = typeof build === 'string' ? build : build();
    } catch {
      return toastError(
        "That name can't be used in a console command. Stop the server and edit the list file instead.",
      );
    }
    if (!sock.send('send command', command)) return toastError('Console is reconnecting — try again.');
    toast(ok);
    // the server rewrites the JSON files shortly after the command
    setTimeout(refetchLists, 1200);
    setTimeout(refetchLists, 4000);
    if (tab === 'online') setTimeout(online.refresh, 1500);
  };

  /** Stopped: edit the JSON file directly (removals only — adds need a Mojang UUID). */
  const editFile = async (file: string, next: unknown[], ok: string) => {
    try {
      await fileApi.write(id, file, serializeList(next));
      toast(ok);
      refetchLists();
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Could not update the file');
    }
  };

  const askName = (title: string) =>
    promptDialog({
      title,
      confirmLabel: 'Add',
      input: { label: 'Player name', placeholder: 'Steve', validate: nameRule },
    });
  const askReason = (title: string, danger = true) =>
    promptDialog({
      title,
      confirmLabel: danger ? 'Ban' : 'Kick',
      danger,
      input: { label: 'Reason (optional)', validate: () => null },
    });

  const offlineAdd = async (kind: 'whitelist' | 'ops', name: string) => {
    try {
      const p = fromUsercache(usercache.data, name) ?? (ext.data === true ? await lookupProfile(name) : null);
      if (!p)
        return toastError(
          ext.data === true
            ? `No Minecraft account is called ${name}.`
            : `${name} hasn't joined this server yet, so their account ID isn't known. Start the server to add new players.`,
        );
      const list = (kind === 'ops' ? ops.data : whitelist.data) ?? [];
      if (list.some((e) => e.uuid === p.uuid || e.name.toLowerCase() === p.name.toLowerCase()))
        return toast(`${p.name} is already ${kind === 'ops' ? 'an operator' : 'whitelisted'}`);
      const level = Number(props.data?.['op-permission-level']) || 4;
      const entry =
        kind === 'ops'
          ? { uuid: p.uuid, name: p.name, level, bypassesPlayerLimit: false }
          : { uuid: p.uuid, name: p.name };
      await editFile(
        kind === 'ops' ? files.ops : files.whitelist,
        [...list, entry],
        kind === 'ops' ? `${p.name} is now an operator` : `Whitelisted ${p.name}`,
      );
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Lookup failed');
    }
  };

  const opNames = new Set((ops.data ?? []).map((o) => o.name.toLowerCase()));
  const wlNames = new Set((whitelist.data ?? []).map((w) => w.name.toLowerCase()));

  const counts: Record<Tab, number | undefined> = {
    online: online.known ? online.names.length : undefined,
    whitelist: whitelist.data?.length,
    banned: banned.data && bannedIps.data ? banned.data.length + bannedIps.data.length : undefined,
    ops: ops.data?.length,
    known: usercache.data ? knownPlayers(usercache.data).length : undefined,
  };

  const stoppedHint = !running ? (
    <div className="card ck2 wn">
      <Icon name="bulb" />
      <span>
        {offlineAdds
          ? `The server is ${state ?? 'offline'}. Whitelist and operator changes are written to the files and apply on the next start.${ext.data === true ? '' : ' While stopped you can add players who have joined before.'}`
          : `The server is ${state ?? 'offline'}. Adding players needs it running (the server looks up their account). You can still remove entries.`}
      </span>
    </div>
  ) : null;

  const addButton = (label: string, onClick: () => void, offline?: () => void) =>
    canCmd || (offline && offlineAdds) ? (
      <button
        type="button"
        className="pbtn wh"
        disabled={!live && !(offline && offlineAdds)}
        onClick={live ? onClick : offline}
        title={live || (offline && offlineAdds) ? undefined : 'Start the server first'}
      >
        <Icon name="plus" size={14} /> {label}
      </button>
    ) : null;

  const listError = (q: { error: unknown; refetch: () => void }) =>
    q.error ? (
      <ErrorState
        error={
          q.error instanceof ApiError
            ? q.error
            : new ApiError(0, ['This file is not valid JSON. Fix it in the file manager.'])
        }
        onRetry={() => q.refetch()}
      />
    ) : null;

  const rows = (
    items: { key: string; name: string; sub?: ReactNode; right?: ReactNode; menu?: MenuEntry[] }[],
    empty: string,
  ) =>
    items.length === 0 ? (
      <EmptyState>{empty}</EmptyState>
    ) : (
      <div className="lst">
        {items.map((it) => (
          <div key={it.key} className="lr">
            <Avatar name={it.name} />
            <div className="grow" style={{ minWidth: 0 }}>
              <b>{it.name}</b>
              {it.sub ? <small>{it.sub}</small> : null}
            </div>
            {it.right}
            {it.menu?.length ? (
              <Menu
                label={`Actions for ${it.name}`}
                placement="bottom-end"
                entries={it.menu}
                trigger={(p) => (
                  <button type="button" className="ib" aria-label={`Actions for ${it.name}`} {...p}>
                    <Icon name="dots" />
                  </button>
                )}
              />
            ) : null}
          </div>
        ))}
      </div>
    );

  let body: ReactNode;
  if (tab === 'online') {
    body = !canCmd ? (
      <EmptyState>You need console permission to see who's online.</EmptyState>
    ) : !running ? (
      <EmptyState>The server is {state ?? 'offline'} — nobody is online.</EmptyState>
    ) : !online.known ? (
      <Loading label="Asking the server">
        <Skeleton h={48} r={14} />
      </Loading>
    ) : (
      rows(
        online.names.map((n) => ({
          key: n,
          name: n,
          sub:
            [
              opNames.has(n.toLowerCase()) ? 'Operator' : null,
              wlNames.has(n.toLowerCase()) ? 'Whitelisted' : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Player',
          menu: [
            {
              type: 'item',
              label: 'Kick',
              icon: 'out',
              onSelect: () =>
                void askReason(`Kick ${n}`, false).then(
                  (r) => r !== null && run(() => cmd.kick(n, r), `Kicked ${n}`),
                ),
            },
            opNames.has(n.toLowerCase())
              ? {
                  type: 'item',
                  label: 'Remove operator',
                  icon: 'shield',
                  onSelect: () => run(() => cmd.deop(n), `${n} is no longer an operator`),
                }
              : {
                  type: 'item',
                  label: 'Make operator',
                  icon: 'shield',
                  onSelect: () => run(() => cmd.op(n), `${n} is now an operator`),
                },
            wlNames.has(n.toLowerCase())
              ? {
                  type: 'item',
                  label: 'Remove from whitelist',
                  icon: 'x',
                  onSelect: () => run(() => cmd.whitelistRemove(n), `Removed ${n} from the whitelist`),
                }
              : {
                  type: 'item',
                  label: 'Add to whitelist',
                  icon: 'check',
                  onSelect: () => run(() => cmd.whitelistAdd(n), `Whitelisted ${n}`),
                },
            { type: 'sep' },
            {
              type: 'item',
              label: 'Ban',
              icon: 'lock',
              danger: true,
              onSelect: () =>
                void askReason(`Ban ${n}`).then((r) => r !== null && run(() => cmd.ban(n, r), `Banned ${n}`)),
            },
          ],
        })),
        'Nobody is online right now.',
      )
    );
  } else if (tab === 'whitelist') {
    body = (
      <>
        {props.data && !whitelistOn ? (
          <div className="card ck2 wn" style={{ alignItems: 'center' }}>
            <Icon name="gauge" />
            <span className="grow">
              The whitelist is off, so anyone can join. Entries here only matter once it's on.
            </span>
            {canCmd && live ? (
              <button
                type="button"
                className="pbtn ol"
                onClick={() => run(() => cmd.whitelistOn(), 'Whitelist turned on')}
              >
                Turn on
              </button>
            ) : (
              <Link className="pbtn ol" to={`/servers/${id}/properties`}>
                Open properties
              </Link>
            )}
          </div>
        ) : null}
        {stoppedHint}
        {listError(whitelist) ??
          rows(
            (whitelist.data ?? []).map((w) => ({
              key: w.uuid ?? w.name,
              name: w.name,
              sub: <span className="mono">{w.uuid ?? 'no UUID'}</span>,
              right:
                (live && canCmd) || (canEdit && !running) ? (
                  <button
                    type="button"
                    className="ib"
                    aria-label={`Remove ${w.name} from whitelist`}
                    onClick={() =>
                      live && canCmd
                        ? run(() => cmd.whitelistRemove(w.name), `Removed ${w.name}`)
                        : void editFile(
                            files.whitelist,
                            withoutName(whitelist.data ?? [], w.name),
                            `Removed ${w.name}`,
                          )
                    }
                  >
                    <Icon name="trash" />
                  </button>
                ) : null,
            })),
            'No whitelisted players.',
          )}
      </>
    );
  } else if (tab === 'known') {
    // everyone who has joined (usercache.json), newest first, with quick whitelist/op
    const canAdd = (live && canCmd) || (canEdit && !running);
    body =
      listError(usercache) ??
      rows(
        knownPlayers(usercache.data).map((k) => ({
          key: k.uuid,
          name: k.name,
          sub: (
            <span>
              {k.seen ? `last seen about ${ago(k.seen.toISOString())}` : 'last seen unknown'}
              {wlNames.has(k.name.toLowerCase()) ? ' · whitelisted' : ''}
              {opNames.has(k.name.toLowerCase()) ? ' · operator' : ''}
            </span>
          ),
          right: canAdd ? (
            <span style={{ display: 'inline-flex', gap: 6 }}>
              {!wlNames.has(k.name.toLowerCase()) ? (
                <button
                  type="button"
                  className="pbtn ol qp"
                  onClick={() =>
                    live && canCmd
                      ? run(() => cmd.whitelistAdd(k.name), `Whitelisted ${k.name}`)
                      : void offlineAdd('whitelist', k.name)
                  }
                >
                  Whitelist
                </button>
              ) : null}
              {!opNames.has(k.name.toLowerCase()) ? (
                <button
                  type="button"
                  className="pbtn ol qp"
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: `Make ${k.name} an operator?`,
                      message: 'Operators can run server commands in game.',
                      confirmLabel: 'Make operator',
                    });
                    if (!ok) return;
                    if (live && canCmd) run(() => cmd.op(k.name), `${k.name} is now an operator`);
                    else void offlineAdd('ops', k.name);
                  }}
                >
                  Op
                </button>
              ) : null}
            </span>
          ) : null,
        })),
        'Nobody has joined this server yet (no usercache.json entries).',
      );
  } else if (tab === 'ops') {
    body = (
      <>
        {stoppedHint}
        {listError(ops) ??
          rows(
            (ops.data ?? []).map((o) => ({
              key: o.uuid ?? o.name,
              name: o.name,
              sub: (
                <>
                  Level {o.level}
                  {o.bypassesPlayerLimit ? ' · bypasses player limit' : ''}
                </>
              ),
              right: (
                <>
                  {canEdit && !running ? (
                    <div className="seg" role="radiogroup" aria-label={`Operator level for ${o.name}`}>
                      {[1, 2, 3, 4].map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          role="radio"
                          aria-checked={o.level === lv}
                          className={o.level === lv ? 'on' : ''}
                          onClick={() =>
                            void editFile(
                              files.ops,
                              (ops.data ?? []).map((x) => (x.name === o.name ? { ...x, level: lv } : x)),
                              `${o.name} is now level ${lv}`,
                            )
                          }
                        >
                          {lv}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {(live && canCmd) || (canEdit && !running) ? (
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Remove operator ${o.name}`}
                      onClick={() =>
                        live && canCmd
                          ? run(() => cmd.deop(o.name), `${o.name} is no longer an operator`)
                          : void editFile(
                              files.ops,
                              withoutName(ops.data ?? [], o.name),
                              `${o.name} is no longer an operator`,
                            )
                      }
                    >
                      <Icon name="trash" />
                    </button>
                  ) : null}
                </>
              ),
            })),
            'No operators.',
          )}
        {running && canEdit ? (
          <p className="cap">
            Stop the server to change operator levels (the running server would overwrite ops.json).
          </p>
        ) : null}
      </>
    );
  } else {
    const ipRows = (bannedIps.data ?? []).map((b) => ({
      key: `ip:${b.ip}`,
      name: redact ? maskAddress(b.ip) : b.ip,
      sub: `IP ban${b.reason ? ` · ${b.reason}` : ''}${b.expires && b.expires !== 'forever' ? ` · until ${b.expires}` : ''}`,
      right:
        (live && canCmd) || (canEdit && !running) ? (
          <button
            type="button"
            className="pbtn ol"
            onClick={() =>
              live && canCmd
                ? run(() => cmd.pardonIp(b.ip), `Unbanned ${redact ? maskAddress(b.ip) : b.ip}`)
                : void editFile(
                    files.bannedIps,
                    (bannedIps.data ?? []).filter((x) => x.ip !== b.ip),
                    `Unbanned ${redact ? maskAddress(b.ip) : b.ip}`,
                  )
            }
          >
            Unban
          </button>
        ) : null,
    }));
    body = (
      <>
        {stoppedHint}
        {listError(banned) ??
          listError(bannedIps) ??
          rows(
            [
              ...(banned.data ?? []).map((b) => ({
                key: b.uuid ?? b.name,
                name: b.name,
                sub: `${b.reason || 'No reason'}${b.source ? ` · by ${b.source}` : ''}${b.expires && b.expires !== 'forever' ? ` · until ${b.expires}` : ''}`,
                right:
                  (live && canCmd) || (canEdit && !running) ? (
                    <button
                      type="button"
                      className="pbtn ol"
                      onClick={() =>
                        live && canCmd
                          ? run(() => cmd.pardon(b.name), `Unbanned ${b.name}`)
                          : void editFile(
                              files.banned,
                              withoutName(banned.data ?? [], b.name),
                              `Unbanned ${b.name}`,
                            )
                      }
                    >
                      Unban
                    </button>
                  ) : null,
              })),
              ...ipRows,
            ],
            'Nobody is banned.',
          )}
      </>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'online', label: 'Online' },
    { id: 'whitelist', label: 'Whitelist' },
    { id: 'banned', label: 'Banned' },
    { id: 'ops', label: 'Operators' },
    ...(can(server, 'files.read-content') ? [{ id: 'known' as const, label: 'Known players' }] : []),
  ];

  const headerAction =
    tab === 'online' ? (
      canCmd && running ? (
        <button
          type="button"
          className="pbtn ol"
          onClick={online.refresh}
          disabled={!live || online.refreshing}
        >
          <Icon name="refresh" size={14} /> {online.refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      ) : null
    ) : tab === 'whitelist' ? (
      addButton(
        'Add player',
        () =>
          void askName('Add to whitelist').then(
            (n) => n && run(() => cmd.whitelistAdd(n), `Whitelisted ${n}`),
          ),
        () => void askName('Add to whitelist').then((n) => n && void offlineAdd('whitelist', n)),
      )
    ) : tab === 'ops' ? (
      addButton(
        'Add operator',
        () => void askName('Make operator').then((n) => n && run(() => cmd.op(n), `${n} is now an operator`)),
        () => void askName('Make operator').then((n) => n && void offlineAdd('ops', n)),
      )
    ) : tab === 'banned' && canCmd ? (
      <Menu
        label="Ban"
        placement="bottom-end"
        entries={[
          {
            type: 'item',
            label: 'Ban player',
            icon: 'at',
            disabled: !live,
            onSelect: () =>
              void askName('Ban player').then(
                (n) =>
                  n &&
                  void askReason(`Ban ${n}`).then(
                    (r) => r !== null && run(() => cmd.ban(n, r), `Banned ${n}`),
                  ),
              ),
          },
          {
            type: 'item',
            label: 'Ban IP address',
            icon: 'globe',
            disabled: !live,
            onSelect: () =>
              void promptDialog({
                title: 'Ban IP address',
                confirmLabel: 'Next',
                input: {
                  label: 'IP address',
                  placeholder: '203.0.113.7',
                  validate: (v) => (isValidIp(v.trim()) ? null : 'Enter a valid IPv4 or IPv6 address.'),
                },
              }).then(
                (ip) =>
                  ip &&
                  void askReason(`Ban ${redact ? maskAddress(ip) : ip}`).then(
                    (r) =>
                      r !== null && run(() => cmd.banIp(ip, r), `Banned ${redact ? maskAddress(ip) : ip}`),
                  ),
              ),
          },
        ]}
        trigger={(p) => (
          <button type="button" className="pbtn wh" disabled={!live} {...p}>
            <Icon name="plus" size={14} /> Ban
          </button>
        )}
      />
    ) : null;

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Players</h2>
          <p className="mute">
            {online.known && running
              ? `${online.names.length}${online.max ? ` of ${online.max}` : ''} online`
              : running
                ? 'Server running'
                : `Server ${state ?? 'offline'}`}
          </p>
        </div>
        {headerAction}
      </div>
      <div className="tabs" role="tablist" aria-label="Player lists">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'tab on' : 'tab'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {counts[t.id] !== undefined ? <small className="mute">{counts[t.id]}</small> : null}
          </button>
        ))}
      </div>
      {(tab === 'whitelist' && whitelist.isPending) ||
      (tab === 'ops' && ops.isPending) ||
      (tab === 'banned' && (banned.isPending || bannedIps.isPending)) ? (
        <Loading>
          <Skeleton h={120} r={14} />
        </Loading>
      ) : (
        body
      )}
    </>
  );
}

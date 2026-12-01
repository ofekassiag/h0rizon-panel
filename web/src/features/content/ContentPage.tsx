// Content (design system Content): plugins or mods, datapacks and the resource pack, with status from the boot log,
// updates from the extension's marketplace engine, on/off by moving jars to `.disabled/`, and dependencies.
import { parseAnsi } from '@h0/core/ansi';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import {
  bootLog,
  contentRows,
  dependants,
  dependencies,
  hueOf,
  type LoadState,
  loadStateFor,
  type Row,
  toggledPath,
} from '@h0/core/content';
import { changeText, recentChanges } from '@h0/core/contentChanges';
import { bytes } from '@h0/core/format';
import type { Finding } from '@h0/core/marketEngine';
import { parseProperties, toRecord } from '@h0/core/minecraft/properties';
import { detectSoftware } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { ago } from '@h0/core/time';
import { uploadFile } from '@h0/core/upload';
import {
  Alert,
  Button,
  ConfirmDialog,
  Dot,
  type DotTone,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Menu,
  type MenuEntry,
  RichDialog,
  Skeleton,
  Switch,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { uploadTransport } from '@/features/files/queries';
import { readText, useGameRoot, useServer } from '@/features/server/queries';
import { LockBanner, useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Announcements } from '@/shell/Announcements';
import {
  checkUpdates,
  fetchDiagnosis,
  installVersion,
  moveJar,
  removeItems,
  updateItems,
  useDescriptions,
  useDisabled,
  useInstalled,
} from './api';
import { VersionsDialog } from './Versions';

type Tab = 'main' | 'datapacks' | 'pack' | 'updates';
const PAGE = 25;

/** Changes that wait for a restart, per server (kept across page visits until the server starts again). */
const usePendingRestart = create<{
  by: Record<string, string[]>;
  add: (id: string, t: string) => void;
  clear: (id: string) => void;
}>((set) => ({
  by: {},
  add: (id, t) => set((s) => ({ by: { ...s.by, [id]: [...(s.by[id] ?? []), t] } })),
  clear: (id) => set((s) => ({ by: { ...s.by, [id]: [] } })),
}));

const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });

export function ContentPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="fm2" aria-busy="true" />;
  return <Content s={server.data} />;
}

type Status = { tone: DotTone; text: string; fix?: 'update' | 'console' };

function statusOf(
  r: Row,
  st: LoadState | null,
  power: string | null,
  pending: string[],
  modded: boolean,
  logHasBoot: boolean,
): Status {
  if (!r.enabled) return { tone: 'idle', text: 'Disabled' };
  if (pending.includes(r.file)) return { tone: 'starting', text: 'Restart to load' };
  if (st?.errors)
    return {
      tone: 'error',
      text: st.since ? `Errors since ${st.since}` : 'Errors in the log',
      fix: 'console',
    };
  if (r.category === 'datapack') return { tone: 'running', text: 'In the world' };
  if (power !== 'running') return { tone: 'idle', text: 'Server stopped' };
  if (modded || st?.loaded) return { tone: 'running', text: 'Loaded' };
  // the console history may not reach back to the boot: only say "not loaded" when the log shows plugins loading
  if (!logHasBoot) return { tone: 'running', text: 'Running' };
  return { tone: 'starting', text: 'Not loaded' };
}

function Content({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const { root, multi } = useGameRoot(s);
  const target = multi && root ? (root.split('/').pop() ?? null) : null;
  const store = useServerStore();
  const lines = useConsole(store, (x) => x.lines);
  const power = useConsole(store, (x) => x.power);
  const pendingAll = usePendingRestart((x) => x.by[id]);
  const pending = pendingAll ?? [];
  const addPending = usePendingRestart((x) => x.add);
  const clearPending = usePendingRestart((x) => x.clear);
  const seenStart = useRef(power);
  if (seenStart.current !== power) {
    if (power === 'starting' && pending.length) queueMicrotask(() => clearPending(id));
    seenStart.current = power;
  }

  const readable = can(s, 'files.read') && !s.is_suspended;
  const installed = useInstalled(id, target, readable && root !== null);
  const descs = useDescriptions(installed.data?.items ?? []);
  // who changed what (Recently changed): the newest 50 server activity entries
  const acts = useQuery({
    queryKey: ['server', id, 'activity', 'recent'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/activity', {
          params: { path: { server: id }, query: { page: 1, per_page: 50 } },
        }),
      ).then((d) => (d.activities as unknown as { data: unknown[] }).data),
    enabled: can(s, 'activity.read'),
    retry: false,
    staleTime: 30_000,
  });
  const software = detectSoftware({
    consoleLines: [],
    pingVersion: null,
    jar: null,
    eggName: s.egg?.name ?? null,
  });
  const props = useQuery({
    queryKey: ['server', id, 'files', 'mc', root, '/server.properties'],
    queryFn: async () => {
      const t = await readText(id, `${root === '/' ? '' : root}/server.properties`);
      return t === null ? null : parseProperties(t);
    },
    enabled: root !== null && can(s, 'files.read-content'),
    retry: false,
  });
  const rawRows = contentRows(installed.data, []);
  const modded =
    rawRows.some((r) => r.category === 'mod') ||
    /fabric|forge|quilt/i.test(`${software.name} ${s.egg?.name}`);
  const addonDir = modded ? 'mods' : 'plugins';
  const disabled = useDisabled(id, root, [addonDir], readable);
  const rows = useMemo(
    () => contentRows(installed.data, disabled.data ?? []),
    [installed.data, disabled.data],
  );
  const log = useMemo(
    () =>
      bootLog(
        lines
          .filter((l) => !l.kind)
          .map((l) =>
            parseAnsi(l.text)
              .map((x) => x.text)
              .join(''),
          ),
      ),
    [lines],
  );

  const main = rows.filter((r) => r.category === (modded ? 'mod' : 'plugin'));
  const packs = rows.filter((r) => r.category === 'datapack');
  const rp = props.data ? toRecord(props.data)['resource-pack'] : '';
  const updates = rows.filter((r) => r.update);
  const [tab, setTab] = useState<Tab>('main');
  const [filter, setFilter] = useState('');
  const [fStatus, setFStatus] = useState<string[]>([]);
  const [fSource, setFSource] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [remove, setRemove] = useState<Row | null>(null);
  const [versionsOf, setVersionsOf] = useState<Row | null>(null);
  const [updAll, setUpdAll] = useState<Row[] | null>(null);
  const [checking, setChecking] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id, 'content'] });
  const logHasBoot = [...log.values()].some((v) => v.loaded);
  const status = (r: Row) => statusOf(r, loadStateFor(r, log), power, pending, modded, logHasBoot);
  const list = tab === 'main' ? main : tab === 'datapacks' ? packs : tab === 'updates' ? updates : [];
  const shown = list.filter(
    (r) =>
      (!filter || `${r.name} ${r.file}`.toLowerCase().includes(filter.toLowerCase())) &&
      (!fStatus.length || fStatus.includes(status(r).text.replace(/ since.*/, ''))) &&
      (!fSource.length || fSource.includes(r.source)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const slice = shown.slice(pg * PAGE, pg * PAGE + PAGE);
  const total = main.reduce((a, r) => a + r.size, 0);
  const canWrite = can(s, 'files.create') && can(s, 'files.update');
  const label = modded ? 'Mods' : 'Plugins';
  const one = modded ? 'mod' : 'plugin';
  const base = root ?? '/';

  const toggle = async (r: Row) => {
    setBusy(r.path);
    try {
      await moveJar(id, base, r.path, toggledPath(r));
      addPending(id, r.file);
      toast({
        title: `${r.name} turned ${r.enabled ? 'off' : 'on'}`,
        description: 'It applies on the next restart.',
        tone: 'ok',
      });
      await refresh();
    } catch (e) {
      fail(`Couldn’t turn ${r.name} ${r.enabled ? 'off' : 'on'}`)(e);
    } finally {
      setBusy(null);
    }
  };
  const update = async (rs: Row[]) => {
    setBusy(rs.length === 1 ? (rs[0]?.path ?? null) : 'all');
    toast({
      title: rs.length === 1 ? `Updating ${rs[0]?.name}…` : `Updating ${rs.length} ${label.toLowerCase()}…`,
      tone: 'working',
    });
    try {
      await updateItems(
        id,
        target,
        rs.map((r) => r.item?.path ?? r.path),
      );
      for (const r of rs) addPending(id, r.file);
      toast({ title: 'Updated', description: 'Restart the server to load the new versions.', tone: 'ok' });
    } catch (e) {
      fail('Couldn’t update')(e);
    } finally {
      setBusy(null);
      await refresh();
    }
  };
  const doRemove = async (r: Row) => {
    setBusy(r.path);
    try {
      if (r.item && r.enabled) await removeItems(id, target, [r.item.path]);
      else {
        const { files } = await import('@/features/files/queries');
        const dir = r.path.split('/').slice(0, -1).join('/');
        await files.remove(id, `${base === '/' ? '' : base}/${dir}`, [r.file]);
      }
      addPending(id, r.file);
      toast({ title: `${r.name} removed`, tone: 'ok' });
    } catch (e) {
      fail(`Couldn’t remove ${r.name}`)(e);
    } finally {
      setBusy(null);
      await refresh();
    }
  };
  const upload = async (f: File) => {
    if (!/\.jar$/i.test(f.name))
      return fail('That isn’t a jar')(new Error(`Pick a .jar file for ${addonDir}/.`));
    try {
      await uploadFile(uploadTransport(id), {
        file: f,
        directory: `${base === '/' ? '' : base}/${addonDir}`,
        path: f.name,
      });
      addPending(id, f.name);
      toast({ title: `${f.name} uploaded`, description: 'Restart the server to load it.', tone: 'ok' });
      await refresh();
    } catch (e) {
      fail('Upload failed')(e);
    }
  };

  const pickVersion = async (r: Row, v: { id: string; version_number: string }) => {
    if (!r.item) return;
    setBusy(r.path);
    toast({ title: `Installing ${r.name} ${v.version_number}…`, tone: 'working' });
    try {
      await installVersion(id, target, {
        category: r.item.category,
        provider: r.item.provider,
        project_id: r.item.project_id,
        version_id: v.id,
      });
      addPending(id, r.file);
      setVersionsOf(null);
      toast({
        title: `${r.name} ${v.version_number} installed`,
        description: 'Restart the server to load it.',
        tone: 'ok',
      });
    } catch (e) {
      fail(`Couldn’t install ${r.name} ${v.version_number}`)(e);
    } finally {
      setBusy(null);
      await refresh();
    }
  };
  const menu = (r: Row): MenuEntry[] => [
    ...(r.item?.provider === 'modrinth'
      ? [
          {
            label: 'Open page',
            icon: 'out',
            onSelect: () =>
              platform().openExternal(
                `https://modrinth.com/project/${encodeURIComponent(r.item?.project_id ?? '')}`,
              ),
          } as MenuEntry,
        ]
      : []),
    {
      label: 'Configure in Files',
      icon: 'folder',
      onSelect: () => {
        void navigate({
          to: '/servers/$id/files',
          params: { id },
          search: { path: `${base === '/' ? '' : base}/${r.path.split('/').slice(0, -1).join('/')}` },
        });
      },
    },
    ...(r.update && canWrite
      ? [{ label: `Update to ${r.update}`, icon: 'up', onSelect: () => void update([r]) } as MenuEntry]
      : []),
    ...(r.item && canWrite && ['modrinth', 'hangar', 'curseforge'].includes(r.item.provider)
      ? [{ label: 'Versions…', icon: 'list', onSelect: () => setVersionsOf(r) } as MenuEntry]
      : []),
    ...(can(s, 'files.delete')
      ? [
          { kind: 'separator' } as MenuEntry,
          { label: 'Remove…', icon: 'trash', danger: true, onSelect: () => setRemove(r) } as MenuEntry,
        ]
      : []),
  ];

  const errs = main.filter((r) => status(r).tone === 'error');
  const works = main.filter((r) => r.enabled && status(r).text === 'Loaded').length;
  const flagged = rows.filter((r) => r.item?.flag);
  const deps = dependencies(rows);
  const recent = recentChanges(
    rows.map((r) => ({ name: r.name, version: r.version, installed_at: r.item?.installed_at })),
    (acts.data ?? []) as Parameters<typeof recentChanges>[1],
    4,
  );
  const tabLabel = (icon: IconName, text: string) => (
    <>
      <Icon name={icon} size={14} />
      {text}
    </>
  );

  return (
    <div className="fm2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Content</h2>
          <div className="meta">
            <span>
              <Icon name="box" size={13} />
              {s.name}
            </span>
            {software.name ? (
              <>
                <span>·</span>
                <span>{software.name}</span>
              </>
            ) : null}
            <span>·</span>
            <span>
              {main.length} {main.length === 1 ? one : label.toLowerCase()} · {bytes(total)}
            </span>
          </div>
        </div>
        {canWrite ? (
          <>
            <Button
              variant="outline"
              icon="upload"
              aria-label="Upload jar"
              onClick={() => pick.current?.click()}
            >
              <span className="lbx">Upload jar</span>
            </Button>
            <input
              ref={pick}
              type="file"
              accept=".jar"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f);
              }}
            />
          </>
        ) : null}
        <Button
          variant="outline"
          icon="refresh"
          aria-label="Check for updates"
          busy={checking}
          onClick={async () => {
            setChecking(true);
            try {
              const r = await checkUpdates(id, target);
              toast({
                title: r.updates.length ? `${r.updates.length} updates found` : 'Everything is up to date',
                tone: 'ok',
              });
              await refresh();
            } catch (e) {
              fail('Couldn’t check for updates')(e);
            } finally {
              setChecking(false);
            }
          }}
        >
          <span className="lbx">Check for updates</span>
        </Button>
        <Link className="pbtn wh" to="/market" search={{ category: modded ? 'mod' : 'plugin' } as never}>
          <Icon name="store" size={14} />
          Browse marketplace
        </Link>
      </div>
      <Tabs
        label="Content"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setPage(0);
        }}
        items={[
          { value: 'main', label: tabLabel('plug', label), count: main.length },
          { value: 'datapacks', label: tabLabel('layers', 'Datapacks'), count: packs.length },
          { value: 'pack', label: tabLabel('spark', 'Resource pack'), count: rp ? 1 : 0 },
          {
            value: 'updates',
            label: (
              <>
                <Icon name="refresh" size={14} />
                Updates
                {updates.length ? <span className="wd" role="img" aria-label="Updates waiting" /> : null}
              </>
            ),
            count: updates.length,
          },
        ]}
      >
        <TabPanel value={tab}>
          <Announcements server={s.uuid} />
          <LockBanner s={s} />
          <div className="pg3-two">
            <div>
              {tab === 'pack' ? (
                <ResourcePack url={rp ?? ''} id={id} />
              ) : (
                <div className="dtx">
                  <div className="dtx-tb">
                    <div className="spill">
                      <Icon name="search" size={14} />
                      <input
                        placeholder={`Filter ${tab === 'datapacks' ? 'datapacks' : label.toLowerCase()}…`}
                        aria-label={`Filter ${tab === 'datapacks' ? 'datapacks' : label.toLowerCase()}`}
                        value={filter}
                        onChange={(e) => {
                          setFilter(e.target.value);
                          setPage(0);
                        }}
                      />
                    </div>
                    <Facet
                      name="Status"
                      values={[
                        'Loaded',
                        'Running',
                        'Errors',
                        'Not loaded',
                        'Restart to load',
                        'Disabled',
                        'Server stopped',
                      ]}
                      on={fStatus}
                      set={setFStatus}
                    />
                    <Facet
                      name="Source"
                      values={['Modrinth', 'Hangar', 'CurseForge', 'SpigotMC', 'Uploaded']}
                      on={fSource}
                      set={setFSource}
                    />
                    <span className="grow" />
                    {updates.length && canWrite ? (
                      <Button
                        variant="outline"
                        size="sm"
                        icon="up"
                        busy={busy === 'all'}
                        onClick={() => setUpdAll(updates)}
                      >
                        Update all <small style={{ marginInlineStart: 4 }}>{updates.length}</small>
                      </Button>
                    ) : null}
                  </div>
                  <div
                    className="acard atb"
                    style={{
                      ['--cols' as string]: '44px minmax(0,1.9fr) 96px 130px minmax(0,1.1fr) 32px',
                      ['--pc' as string]: '44px minmax(0,1fr) 32px',
                    }}
                  >
                    <div className="r h">
                      <span>
                        <span className="sr">Enabled</span>
                      </span>
                      <span>
                        <span className="srt">
                          {tab === 'datapacks' ? 'Datapack' : modded ? 'Mod' : 'Plugin'} ↑
                        </span>
                      </span>
                      <span className="x">Source</span>
                      <span className="x">Status</span>
                      <span className="x">Update</span>
                      <span />
                    </div>
                    {installed.isPending && readable ? (
                      [0, 1, 2].map((k) => (
                        <div className="r" key={k}>
                          <span />
                          <Skeleton w="60%" h={14} />
                        </div>
                      ))
                    ) : installed.isError ? (
                      <div className="r">
                        <span />
                        <span className="mute">
                          The content list isn’t available: {(installed.error as Error).message}
                        </span>
                      </div>
                    ) : slice.length ? (
                      slice.map((r) => {
                        const st = status(r);
                        return (
                          <div key={r.path} className={r.enabled ? 'r' : 'r off'}>
                            {r.category === 'datapack' ? (
                              <span />
                            ) : (
                              <Switch
                                label={`Enable ${r.name}`}
                                checked={r.enabled}
                                disabled={!canWrite || busy === r.path}
                                onChange={() => void toggle(r)}
                              />
                            )}
                            <span className="cn-nm">
                              <span className="cn-ic" style={{ ['--h' as string]: hueOf(r.name) }}>
                                {r.item?.icon_url ? (
                                  <img src={r.item.icon_url} alt="" width={20} height={20} />
                                ) : (
                                  <Icon name={r.category === 'datapack' ? 'layers' : 'plug'} size={16} />
                                )}
                              </span>
                              <div>
                                <b>
                                  {r.name}{' '}
                                  {r.version ? (
                                    <span className="mute" style={{ fontWeight: 400, fontSize: 12.5 }}>
                                      {r.version}
                                    </span>
                                  ) : null}
                                </b>
                                <small>
                                  {r.item?.flag
                                    ? `Flagged: ${r.item.flag.note ?? r.item.flag.level}`
                                    : (descs.get(`${r.item?.provider}:${r.item?.project_id}`) ?? r.file)}
                                </small>
                              </div>
                            </span>
                            <span className="x">
                              <span className="chip cn-src">{r.source}</span>
                            </span>
                            <span className="x">
                              <span className="cn-st">
                                <Dot tone={st.tone} />
                                {st.text}
                              </span>
                            </span>
                            <span className="cn-up x">
                              {r.update && canWrite ? (
                                <Button
                                  variant="outline"
                                  icon="up"
                                  busy={busy === r.path}
                                  onClick={() => void update([r])}
                                >
                                  {r.update}
                                </Button>
                              ) : st.fix === 'console' ? (
                                <Link
                                  className="lnk"
                                  style={{ fontSize: 12.5 }}
                                  to="/servers/$id"
                                  params={{ id }}
                                >
                                  View in console
                                </Link>
                              ) : (
                                <span className="mute">{r.item ? 'Up to date' : '—'}</span>
                              )}
                            </span>
                            <span className="acts">
                              <Menu
                                trigger={<IconButton icon="dots" label={`Actions for ${r.name}`} />}
                                items={menu(r)}
                              />
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="r">
                        <span />
                        <span className="mute">
                          {list.length
                            ? 'Nothing matches the filter.'
                            : tab === 'updates'
                              ? 'Nothing to update. Check for updates to look again.'
                              : tab === 'datapacks'
                                ? 'No datapacks in this world.'
                                : `No ${label.toLowerCase()} yet. Upload a jar, or install from the marketplace.`}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="pgft">
                    <span>
                      {slice.length} of {list.length} shown · {bytes(list.reduce((a, r) => a + r.size, 0))}
                    </span>
                    <span className="grow" />
                    <span>
                      Page {pg + 1} of {pages}
                    </span>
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
                  </div>
                </div>
              )}
            </div>
            <div>
              {pending.length ? (
                <Alert
                  tone="warn"
                  icon="refresh"
                  title={`Restart to apply ${pending.length} ${pending.length === 1 ? 'change' : 'changes'}`}
                >
                  {pending.slice(0, 3).join(', ')}
                  {pending.length > 3 ? ` and ${pending.length - 3} more` : ''} changed since the server
                  started.
                </Alert>
              ) : null}
              <div className="side-h">
                <h3>Health</h3>
                <span className="hint">{software.name ?? s.egg?.name}</span>
              </div>
              <div className="igrp">
                <div className="irow sm">
                  <span className="irow-m ok">
                    <Icon name="check" size={14} />
                  </span>
                  <span className="irow-c">
                    <b>
                      {power === 'running' && logHasBoot
                        ? `${works} loaded without errors`
                        : `${main.filter((r) => r.enabled).length} turned on`}
                    </b>
                    <small>
                      {power !== 'running'
                        ? 'Start the server to check them'
                        : logHasBoot
                          ? 'From this boot’s log'
                          : 'Restart to read the boot log'}
                    </small>
                  </span>
                </div>
                {flagged.map((r) => (
                  <div className="irow sm" key={`f${r.path}`}>
                    <span className="irow-m bad">
                      <Icon name="shield" size={14} />
                    </span>
                    <span className="irow-c">
                      <b>
                        {r.name} is flagged {r.item?.flag?.level}
                      </b>
                      <small>{r.item?.flag?.note ?? 'Remove it or update it.'}</small>
                    </span>
                  </div>
                ))}
                {errs.map((r) => (
                  <Link className="irow sm" key={`e${r.path}`} to="/servers/$id" params={{ id }}>
                    <span className="irow-m bad">
                      <Icon name="x" size={14} />
                    </span>
                    <span className="irow-c">
                      <b>{r.name} is throwing errors</b>
                      <small>{loadStateFor(r, log)?.firstError ?? ''}</small>
                    </span>
                    <span className="irow-a">
                      <Icon name="chevr" size={14} />
                    </span>
                  </Link>
                ))}
                {updates.length ? (
                  <button type="button" className="irow sm" onClick={() => setTab('updates')}>
                    <span className="irow-m warn">
                      <Icon name="up" size={14} />
                    </span>
                    <span className="irow-c">
                      <b>
                        {updates.length} {updates.length === 1 ? 'update' : 'updates'} waiting
                      </b>
                      <small>
                        {updates
                          .map((r) => r.name)
                          .slice(0, 3)
                          .join(', ')}
                      </small>
                    </span>
                    <span className="irow-a">
                      <Icon name="chevr" size={14} />
                    </span>
                  </button>
                ) : null}
              </div>
              <Problems
                key={target ?? ''}
                id={id}
                target={target}
                enabled={readable && can(s, 'files.read-content')}
              />
              {deps.length ? (
                <>
                  <div className="side-h">
                    <h3>Dependencies</h3>
                  </div>
                  <div className="cn-deps">
                    {deps.map((d) => (
                      <div className="cn-dep" key={d.name}>
                        <b>{d.name}</b>
                        <small>Needed by</small>
                        <div className="chain">
                          {d.by.map((b) => (
                            <span key={b}>{b}</span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
              <div className="side-h">
                <h3>Recently changed</h3>
                {can(s, 'activity.read') ? (
                  <Link className="lnk" style={{ fontSize: 12.5 }} to="/servers/$id/activity" params={{ id }}>
                    Activity
                  </Link>
                ) : null}
              </div>
              <div className="kvl">
                {recent.length ? (
                  recent.map((c, k) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: two changes can share a name and a second
                    <div className="ev" key={`${c.at}${c.name}${k}`}>
                      <Dot tone={c.verb === 'turned off' ? 'idle' : 'running'} />
                      <div className="grow">{changeText(c)}</div>
                      <time dateTime={c.at}>{ago(c.at)}</time>
                    </div>
                  ))
                ) : (
                  <div className="ev">
                    <div className="grow">
                      Nothing yet<small>Installs from the marketplace show here.</small>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabPanel>
      </Tabs>

      <VersionsDialog
        row={versionsOf}
        busy={!!versionsOf && busy === versionsOf.path}
        onPick={(r, v) => void pickVersion(r, v)}
        onClose={() => setVersionsOf(null)}
      />
      <ConfirmDialog
        open={!!remove}
        onOpenChange={(o) => !o && setRemove(null)}
        title={`Remove ${remove?.name ?? ''}?`}
        description={
          remove && dependants(remove, rows).length
            ? `${dependants(remove, rows)
                .map((d) => d.name)
                .join(
                  ' and ',
                )} ${dependants(remove, rows).length === 1 ? 'needs' : 'need'} ${remove.name}. They may stop working.`
            : 'The jar is removed. Its config folder stays, so reinstalling keeps your settings.'
        }
        icon="trash"
        tone="bad"
        confirmLabel={`Remove ${one}`}
        onConfirm={() => {
          const r = remove;
          setRemove(null);
          if (r) void doRemove(r);
        }}
      />
      <RichDialog
        open={!!updAll}
        onOpenChange={(o) => !o && setUpdAll(null)}
        title={`Update ${updAll?.length ?? 0} ${label.toLowerCase()}?`}
        description="A restore point is taken first, so a bad update can be rolled back."
        icon="up"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setUpdAll(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const rs = updAll;
                setUpdAll(null);
                if (rs) void update(rs);
              }}
            >
              Update all
            </Button>
          </>
        }
      >
        <dl className="sum" style={{ margin: 0 }}>
          {(updAll ?? []).map((r) => (
            <div key={r.path}>
              <dt>{r.name}</dt>
              <dd className="mono">
                {r.version ?? '?'} → {r.update}
              </dd>
            </div>
          ))}
        </dl>
      </RichDialog>
    </div>
  );
}

function Facet({
  name,
  values,
  on,
  set,
}: {
  name: string;
  values: string[];
  on: string[];
  set: (v: string[]) => void;
}) {
  return (
    <Menu
      trigger={
        <button type="button" className={on.length ? 'dtx-f' : 'dtx-f dash'} aria-haspopup="menu">
          <Icon name="plus" size={12} />
          {name}
          {on.length ? `: ${on.join(', ')}` : ''}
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
}

function ResourcePack({ url, id }: { url: string; id: string }) {
  return url ? (
    <div className="acard" style={{ padding: 16 }}>
      <b>Server resource pack</b>
      <p className="mute" style={{ wordBreak: 'break-all', margin: '6px 0 12px' }}>
        <code className="mono">{url}</code>
      </p>
      <Link className="pbtn ol btn-sm" to="/servers/$id/settings" params={{ id }} hash="set-configuration">
        Change in Settings
      </Link>
    </div>
  ) : (
    <EmptyState icon="spark" title="No resource pack">
      Players get the game’s own textures. Set a pack’s download link as{' '}
      <code className="mono">resource-pack</code> in server.properties.
    </EmptyState>
  );
}

/**
 * "Check the log": reads the end of the server log for known failures (a plugin that didn't load, Java too old, a
 * missing dependency). A missing dependency names what is missing and links to a marketplace search for it. It runs
 * only when asked: the extension counts a crash on a preset's server each time it finds one.
 */
function Problems({ id, target, enabled }: { id: string; target: string | null; enabled: boolean }) {
  const navigate = useNavigate();
  const [found, setFound] = useState<Finding[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!enabled) return null;
  const check = async () => {
    setBusy(true);
    try {
      setFound((await fetchDiagnosis(id, target)).findings);
    } catch (e) {
      toast({ title: 'Couldn’t read the log', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="side-h">
        <h3>Problems</h3>
        <Button variant="outline" size="sm" icon="refresh" busy={busy} onClick={() => void check()}>
          Check the log
        </Button>
      </div>
      {found ? (
        <div className="igrp">
          {found.length ? (
            found.map((f) => (
              <div className="irow sm" key={`${f.kind}${f.path ?? ''}${f.text}`}>
                <span className="irow-m bad">
                  <Icon name="shield" size={14} />
                </span>
                <span className="irow-c">
                  <b>{f.text}</b>
                  {f.missing?.length ? (
                    <small>
                      {f.missing.map((m) => (
                        <button
                          type="button"
                          className="lnk"
                          key={m}
                          onClick={() =>
                            void navigate({
                              to: '/market',
                              search: {
                                category: f.path?.startsWith('mods/') ? 'mod' : 'plugin',
                                q: m,
                              } as never,
                            })
                          }
                        >
                          Find {m}
                        </button>
                      ))}
                    </small>
                  ) : null}
                </span>
              </div>
            ))
          ) : (
            <div className="irow sm">
              <span className="irow-m ok">
                <Icon name="check" size={14} />
              </span>
              <span className="irow-c">
                <b>Nothing it knows about</b>
                <small>The end of the latest log has none of the failures this check looks for.</small>
              </span>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

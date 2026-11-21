// Files (design system FileManager): page header with Browse · Backups · Trash, the folder listing with a path strip,
// filter, selection bar and drop zone, and a side column (Storage, Quick access, Recent changes, SFTP). Calagopus
// does the work (routes in ./queries); uploads are resumable (@h0/core/upload). Game files live under the game root
// on multi-instance servers, so the listing starts there (PITFALLS: `.h0/active`).
import { eventLabel } from '@h0/core/activity';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import {
  badge,
  baseName,
  canEdit,
  countLine,
  crumbs,
  type Entry,
  fileEvent,
  filterEntries,
  isSqlite,
  jarCount,
  join,
  nameError,
  norm,
  type SortKey,
  sortEntries,
  storageSplit,
  summary,
} from '@h0/core/files';
import { bytes } from '@h0/core/format';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { storage } from '@h0/core/storage';
import { ago } from '@h0/core/time';
import { uploadFile } from '@h0/core/upload';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  ContextMenu,
  EmptyState,
  Field,
  Icon,
  IconButton,
  type IconName,
  Input,
  Kbd,
  Menu,
  type MenuEntry,
  ProgressBar,
  RichDialog,
  SearchPill,
  Skeleton,
  TabPanel,
  Tabs,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type DragEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useAccount } from '@/api/queries';
import { DbExplorer, type DbTarget } from '@/features/databases/Explorer';
import { readText, useGameRoot, useServer, writeText } from '@/features/server/queries';
import { LockBanner, useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Announcements } from '@/shell/Announcements';
import { Advanced } from './Advanced';
import { BackupHeaderActions, BackupsTab } from './BackupsTab';
import {
  files,
  uploadTransport,
  useBackupCount,
  useDirSizes,
  useListing,
  useRefreshFiles,
  useTrash,
} from './queries';
import { CopyToServersDialog, PullDialog } from './Transfer';

const MiB = 1024 * 1024;
type Tab = 'browse' | 'backups' | 'trash';

function copy(text: string, what: string) {
  platform()
    .copy(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }))
    .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
}
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

export function FilesPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const search = useSearch({ strict: false }) as { path?: string; tab?: Tab; view?: 'advanced' };
  const server = useServer(id);
  const s = server.data;
  if (!s) return <div className="fm2" aria-busy="true" />;
  return <Files s={s} path={search.path} tab={search.tab ?? 'browse'} view={search.view} />;
}

function Files({
  s,
  path,
  tab,
  view: viewParam,
}: {
  s: ApiServer;
  path?: string;
  tab: Tab;
  view?: 'advanced';
}) {
  const nav = useNavigate();
  const { root } = useGameRoot(s);
  const home = root ?? '/';
  const dir = norm(path ?? home);
  // Advanced is desktop only (README); the choice is remembered per browser
  const phone = useNarrow();
  const view: 'basic' | 'advanced' = phone
    ? 'basic'
    : (viewParam ?? (storage.get('h0:fm:view') === 'advanced' ? 'advanced' : 'basic'));
  const [advOpen, setAdvOpen] = useState<string | undefined>();
  const [createBk, setCreateBk] = useState(false);
  const go = (p: string, t: Tab = 'browse', v: 'basic' | 'advanced' = view) =>
    nav({
      to: '/servers/$id/files',
      params: { id: s.uuid_short },
      search: {
        path: norm(p) === '/' ? undefined : norm(p),
        tab: t === 'browse' ? undefined : t,
        view: v === 'advanced' ? 'advanced' : undefined,
      },
    });
  const store = useServerStore();
  const stats = useConsole(store, (x) => x.stats);
  const trash = useTrash(s.uuid_short, can(s, 'files.delete'));
  const backups = useBackupCount(s.uuid_short, can(s, 'backups.read'));
  const diskLimit = s.limits.disk * MiB;
  const [upload, setUpload] = useState<FileList | File[] | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [ask, setAsk] = useState<null | 'folder' | 'file'>(null);
  const [pull, setPull] = useState(false);
  const refreshAll = useRefreshFiles(s.uuid_short);
  const canCreate = can(s, 'files.create');

  return (
    <div className="fm2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Files</h2>
          <div className="meta">
            <span>
              <Icon name="folder" size={13} />
              {s.name}
            </span>
            {stats ? (
              <>
                <span>·</span>
                <span>
                  {diskLimit ? `${bytes(stats.disk_bytes)} of ${bytes(diskLimit)}` : bytes(stats.disk_bytes)}
                </span>
              </>
            ) : null}
            {s.sftp_host ? (
              <>
                <span>·</span>
                <span>
                  <span className="dot running" /> SFTP on
                </span>
              </>
            ) : null}
          </div>
        </div>
        {tab === 'backups' ? <BackupHeaderActions s={s} onCreate={() => setCreateBk(true)} /> : null}
        {tab === 'browse' ? (
          <>
            <span className="h0-desk">
              <ToggleGroup
                label="View"
                outline
                value={view}
                onChange={(v) => {
                  storage.set('h0:fm:view', v);
                  go(dir, 'browse', v);
                }}
                options={[
                  {
                    value: 'basic',
                    label: (
                      <>
                        <Icon name="list" size={14} />
                        Basic
                      </>
                    ),
                  },
                  {
                    value: 'advanced',
                    label: (
                      <>
                        <Icon name="edit" size={14} />
                        Advanced
                      </>
                    ),
                  },
                ]}
              />
            </span>
            {canCreate ? (
              <>
                <Button
                  variant="outline"
                  icon="folderplus"
                  aria-label="New folder"
                  onClick={() => setAsk('folder')}
                >
                  <span className="lbx">New folder</span>
                </Button>
                <Button
                  variant="outline"
                  icon="fileplus"
                  aria-label="New file"
                  onClick={() => setAsk('file')}
                >
                  <span className="lbx">New file</span>
                </Button>
                <Button
                  variant="outline"
                  icon="download"
                  aria-label="Download from a link"
                  onClick={() => setPull(true)}
                >
                  <span className="lbx">From link</span>
                </Button>
                <Button variant="primary" icon="upload" onClick={() => picker.current?.click()}>
                  Upload
                </Button>
                <PullDialog
                  s={s}
                  dir={dir}
                  open={pull}
                  onClose={() => setPull(false)}
                  onDone={() => void refreshAll()}
                />
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files?.length) setUpload(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                />
              </>
            ) : null}
          </>
        ) : null}
      </div>
      <Tabs
        label="Files"
        value={tab}
        onChange={(t) => go(dir, t)}
        items={[
          { value: 'browse', label: tabLabel('folder', 'Browse') },
          ...(can(s, 'backups.read')
            ? [
                {
                  value: 'backups' as const,
                  label: tabLabel('shield', 'Backups'),
                  count: backups.data || undefined,
                },
              ]
            : []),
          ...(can(s, 'files.delete')
            ? [
                {
                  value: 'trash' as const,
                  label: tabLabel('trash', 'Trash'),
                  count: trash.data?.total || undefined,
                },
              ]
            : []),
        ]}
      >
        <TabPanel value={tab}>
          <Announcements server={s.uuid} />
          <LockBanner s={s} />
          {tab === 'trash' ? (
            <TrashView s={s} />
          ) : tab === 'backups' ? (
            <BackupsTab s={s} create={createBk} setCreate={setCreateBk} />
          ) : view === 'advanced' ? (
            <>
              {upload ? (
                <Uploads s={s} dir={dir} list={Array.from(upload)} onDone={() => setUpload(null)} />
              ) : null}
              <Advanced
                s={s}
                dir={dir}
                home={home}
                go={(p) => go(p)}
                onBackups={() => go(dir, 'backups')}
                onNew={(k) => setAsk(k)}
                openFirst={advOpen}
              />
              <NewDialog
                s={s}
                dir={dir}
                ask={ask}
                setAsk={setAsk}
                onCreated={(p, kind) => kind === 'file' && setAdvOpen(p)}
              />
            </>
          ) : (
            <Browse
              s={s}
              dir={dir}
              home={home}
              go={go}
              upload={upload}
              clearUpload={() => setUpload(null)}
              onDropFiles={(f) => setUpload(f)}
              ask={ask}
              setAsk={setAsk}
              onPickUpload={() => picker.current?.click()}
            />
          )}
        </TabPanel>
      </Tabs>
    </div>
  );
}

const tabLabel = (icon: IconName, text: string) => (
  <>
    <Icon name={icon} size={14} />
    {text}
  </>
);

/** Pages of file events read for the "By" column and Recent changes (100 per page, the API's maximum). */
const FILE_EVENT_PAGES = 3;

/**
 * File events from the server's activity log (activity.read), newest first. `search` narrows the log to file events
 * (it matches the event name, ILIKE [Verified: calagopus-panel 1.2.9 server_activity.rs]), and up to
 * FILE_EVENT_PAGES pages of 100 are read, so the "By" column looks back up to 300 file changes.
 */
function useFileEvents(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'activity', 'files'],
    queryFn: async () => {
      const out = [];
      for (let page = 1; page <= FILE_EVENT_PAGES; page++) {
        const r = await unwrap(
          api.GET('/api/client/servers/{server}/activity', {
            params: {
              path: { server: s.uuid_short },
              query: { page, per_page: 100, search: 'server:file.' },
            },
          }),
        );
        const rows = r.activities.data;
        out.push(...rows.filter((a) => /^server:file\./.test(a.event)));
        if (rows.length < 100) break;
      }
      return out;
    },
    enabled: can(s, 'activity.read'),
    staleTime: 30_000,
    retry: false,
  });
}

/** Who changed each path last, as far as the recent activity log knows (the listing has no author). */
function useLastEditors(s: ApiServer): Map<string, string> {
  const ev = useFileEvents(s);
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const a of ev.data ?? []) {
      const u = a.user?.username;
      if (!u) continue;
      for (const p of fileEvent(a.event, a.data)?.wrote ?? []) if (!m.has(p)) m.set(p, u);
    }
    return m;
  }, [ev.data]);
}

/* ---------------- browse ---------------- */

function Browse({
  s,
  dir,
  home,
  go,
  upload,
  clearUpload,
  onDropFiles,
  ask,
  setAsk,
  onPickUpload,
}: {
  s: ApiServer;
  dir: string;
  home: string;
  go: (p: string) => void;
  upload: FileList | File[] | null;
  clearUpload: () => void;
  onDropFiles: (f: File[]) => void;
  ask: null | 'folder' | 'file';
  setAsk: (v: null | 'folder' | 'file') => void;
  onPickUpload: () => void;
}) {
  const id = s.uuid_short;
  const list = useListing(id, dir, can(s, 'files.read'));
  const refresh = useRefreshFiles(id);
  const who = useLastEditors(s);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<
    | null
    | { kind: 'rename'; e: Entry }
    | { kind: 'move'; names: string[] }
    | { kind: 'delete'; names: string[] }
    | { kind: 'edit'; name: string }
    | { kind: 'copy-to'; names: string[] }
  >(null);
  // SQLite files open in the database viewer (files/sqlite-query needs files.read-content and files.query-raw)
  const [sqlite, setSqlite] = useState<DbTarget | null>(null);
  const canSqlite = can(s, 'files.read-content') && can(s, 'files.query-raw');
  const browse = (e: Entry) =>
    setSqlite({ kind: 'sqlite', server: id, file: join(dir, e.name), name: e.name });
  const [drag, setDrag] = useState(false);

  // a new folder clears the filter and selection
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on folder change only
  useEffect(() => {
    setSel(new Set());
    setQ('');
  }, [dir]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sel.size && !dialog) setSel(new Set());
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [sel, dialog]);

  const entries = useMemo(
    () => sortEntries(filterEntries(list.data?.entries ?? [], q), sort.key, sort.dir),
    [list.data, q, sort],
  );
  const all = list.data?.entries ?? [];
  const sum = summary(entries);
  const picked = entries.filter((e) => sel.has(e.name));
  const toggle = (name: string, on: boolean) =>
    setSel((p) => {
      const n = new Set(p);
      if (on) n.add(name);
      else n.delete(name);
      return n;
    });
  const open = (e: Entry) => {
    if (e.directory) go(join(dir, e.name));
    else if (isSqlite(e) && canSqlite) browse(e);
    else if (canEdit(e) && can(s, 'files.read-content')) setDialog({ kind: 'edit', name: e.name });
    else void download([e]);
  };
  const download = async (es: Entry[]) => {
    try {
      const one = es.length === 1 ? es[0] : undefined;
      const url = await files.downloadUrl(
        id,
        dir,
        es.map((e) => e.name),
        one ? one.directory : false,
      );
      platform().download(url);
    } catch (e) {
      fail('Couldn’t start the download')(e);
    }
  };
  const archive = async (names: string[]) => {
    try {
      await files.compress(id, dir, names);
      toast({
        title: 'Archiving…',
        description: 'The archive appears in this folder when it’s ready.',
        tone: 'working',
      });
      setTimeout(() => void refresh(), 3000);
      setSel(new Set());
    } catch (e) {
      fail('Couldn’t make the archive')(e);
    }
  };
  const unarchive = async (e: Entry) => {
    try {
      await files.decompress(id, dir, e.name);
      toast({ title: `Unpacking ${e.name}…`, tone: 'working' });
      setTimeout(() => void refresh(), 3000);
    } catch (err) {
      fail('Couldn’t unpack it')(err);
    }
  };
  const rowMenu = (e: Entry): MenuEntry[] => {
    const items: MenuEntry[] = [];
    if (e.directory) items.push({ label: 'Open', icon: 'folder', onSelect: () => open(e) });
    else if (isSqlite(e) && canSqlite)
      items.push({ label: 'Browse tables', icon: 'layers', onSelect: () => browse(e) });
    else if (canEdit(e) && can(s, 'files.read-content'))
      items.push({ label: 'Edit', icon: 'edit', onSelect: () => setDialog({ kind: 'edit', name: e.name }) });
    if (can(s, 'files.read-content'))
      items.push({ label: 'Download', icon: 'download', onSelect: () => void download([e]) });
    if (can(s, 'files.update')) {
      items.push({ label: 'Rename', icon: 'edit', onSelect: () => setDialog({ kind: 'rename', e }) });
      items.push({
        label: 'Move',
        icon: 'arrr',
        onSelect: () => setDialog({ kind: 'move', names: [e.name] }),
      });
    }
    if (can(s, 'files.archive'))
      items.push(
        /\.(zip|tar|tar\.gz|tgz|tar\.xz|7z|tar\.zst|tar\.bz2)$/i.test(e.name)
          ? { label: 'Unpack here', icon: 'box', onSelect: () => void unarchive(e) }
          : { label: 'Archive', icon: 'box', onSelect: () => void archive([e.name]) },
      );
    items.push({ label: 'Copy path', icon: 'copy', onSelect: () => copy(join(dir, e.name), 'Path') });
    if (can(s, 'files.delete'))
      items.push(
        { kind: 'separator' },
        {
          label: 'Delete',
          icon: 'trash',
          danger: true,
          onSelect: () => setDialog({ kind: 'delete', names: [e.name] }),
        },
      );
    return items;
  };
  const sortBtn = (key: SortKey, label: string) => (
    <button
      type="button"
      className="h0-sort"
      aria-label={`Sort by ${label.toLowerCase()}`}
      onClick={() => setSort((p) => ({ key, dir: p.key === key ? (p.dir === 1 ? -1 : 1) : 1 }))}
    >
      {label}
      {sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
    </button>
  );
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (!can(s, 'files.create')) return;
    const f = Array.from(e.dataTransfer.files);
    if (f.length) onDropFiles(f);
  };
  const here = dir === '/' ? '/' : dir;

  if (!can(s, 'files.read'))
    return (
      <EmptyState icon="lock" title="You can’t see this server’s files">
        Ask the owner for file access.
      </EmptyState>
    );

  return (
    <div className="ov-g" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
      {/* the drop target for uploads (the Upload button does the same) */}
      <div
        role="region"
        aria-label={`Files in ${dir}`}
        className={drag ? 'h0-dropping' : undefined}
        onDragOver={(e) => {
          if (!can(s, 'files.create') || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
        }}
        onDrop={onDrop}
      >
        <div className="fm2-bar">
          <nav className="fm2-path" aria-label="Path">
            <Icon name="folder" size={14} />
            {pathCrumbs(dir, home).map((c, i, arr) => (
              <span key={c.path} className="h0-crumb">
                {i > 0 ? <Icon name="chevr" size={12} /> : null}
                {i === arr.length - 1 ? (
                  <span className="cur" aria-current="location">
                    {c.label}
                  </span>
                ) : (
                  <a
                    href={`?path=${encodeURIComponent(c.path)}`}
                    onClick={(ev) => {
                      ev.preventDefault();
                      go(c.path);
                    }}
                  >
                    {c.label}
                  </a>
                )}
              </span>
            ))}
            <IconButton icon="copy" label="Copy path" onClick={() => copy(here, 'Path')} />
          </nav>
          <SearchPill
            label={`Filter in ${baseName(dir) || 'Files'}`}
            placeholder={`Filter in ${baseName(dir) || 'Files'}`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <IconButton icon="refresh" label="Refresh" onClick={() => void refresh()} />
        </div>

        {upload ? <Uploads s={s} dir={dir} list={Array.from(upload)} onDone={clearUpload} /> : null}

        {/* right-click on the list's empty space: make, upload, refresh (rows have their own menu) */}
        <ContextMenu
          items={[
            ...(can(s, 'files.create')
              ? [
                  { label: 'New folder', icon: 'folder' as const, onSelect: () => setAsk('folder') },
                  { label: 'New file', icon: 'file' as const, onSelect: () => setAsk('file') },
                  { label: 'Upload…', icon: 'upload' as const, onSelect: onPickUpload },
                  { kind: 'separator' as const },
                ]
              : []),
            { label: 'Copy path', icon: 'copy' as const, onSelect: () => copy(here, 'Path') },
            { label: 'Refresh', icon: 'refresh' as const, onSelect: () => void refresh() },
          ]}
        >
          <div className="card ftbl">
            <div className="tbl">
              <div className="tr h">
                <Checkbox
                  label="Select all"
                  checked={picked.length === 0 ? false : picked.length === entries.length ? true : 'mixed'}
                  onChange={(on) => setSel(on ? new Set(entries.map((e) => e.name)) : new Set())}
                  disabled={!entries.length}
                />
                {sortBtn('name', 'Name')}
                {sortBtn('size', 'Size')}
                {sortBtn('modified', 'Modified')}
                <span>By</span>
                <span />
              </div>
              {list.isPending ? (
                [0, 1, 2, 3].map((i) => (
                  <div key={i} className="tr">
                    <span />
                    <Skeleton w="60%" h={14} />
                    <Skeleton w={50} h={12} />
                    <Skeleton w={80} h={12} />
                    <span />
                    <span />
                  </div>
                ))
              ) : list.isError ? (
                <div className="h0-fm-empty">
                  <EmptyState
                    icon="x"
                    title="Couldn’t open this folder"
                    small
                    actions={
                      <Button variant="outline" onClick={() => go(home)}>
                        Go to {home === '/' ? 'Files' : 'Game files'}
                      </Button>
                    }
                  >
                    {(list.error as Error).message}
                  </EmptyState>
                </div>
              ) : entries.length === 0 ? (
                <div className="h0-fm-empty">
                  <EmptyState icon="folder" title={q ? 'Nothing matches' : 'This folder is empty'} small>
                    {q
                      ? 'Try fewer words.'
                      : can(s, 'files.create')
                        ? 'Upload files or drop them here.'
                        : null}
                  </EmptyState>
                </div>
              ) : (
                entries.map((e) => {
                  const b = badge(e);
                  const on = sel.has(e.name);
                  return (
                    // right-click (or the menu key) opens the same actions as ⋯ (owner 2026-11-17)
                    <ContextMenu key={e.name} items={rowMenu(e)}>
                      {/* biome-ignore lint/a11y/noStaticElementInteractions: rows open on double-click and Enter (README); every action also has a button */}
                      <div
                        className={on ? 'tr sel' : 'tr'}
                        onDoubleClick={() => open(e)}
                        onKeyDown={(k) => {
                          if (k.key === 'Enter' && k.target === k.currentTarget) open(e);
                        }}
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: rows open with Enter, as the README asks
                        tabIndex={0}
                      >
                        <Checkbox
                          label={`Select ${e.name}`}
                          checked={on}
                          onChange={(v) => toggle(e.name, v)}
                        />
                        <span className="nm2">
                          {b ? (
                            <span className={`ft ${b.cls}`} aria-hidden="true">
                              {b.letter}
                            </span>
                          ) : (
                            <span className="fo" aria-hidden="true">
                              <Icon name="folder" size={14} />
                            </span>
                          )}
                          <span>
                            {e.directory ? (
                              <a
                                href={`?path=${encodeURIComponent(join(dir, e.name))}`}
                                onClick={(ev) => {
                                  ev.preventDefault();
                                  open(e);
                                }}
                              >
                                {e.name}
                              </a>
                            ) : (
                              e.name
                            )}
                          </span>
                        </span>
                        <span className="mute">{e.directory ? '—' : bytes(e.size)}</span>
                        <span className="mute">
                          <time dateTime={e.modified}>{ago(e.modified)}</time>
                        </span>
                        <span className="who">
                          {who.get(join(dir, e.name)) ? (
                            <>
                              <i>{who.get(join(dir, e.name))?.slice(0, 2).toUpperCase()}</i>
                              {who.get(join(dir, e.name))}
                            </>
                          ) : (
                            '—'
                          )}
                        </span>
                        <span className="acts">
                          <Menu
                            trigger={<IconButton icon="dots" label={`Actions for ${e.name}`} />}
                            items={rowMenu(e)}
                          />
                        </span>
                      </div>
                    </ContextMenu>
                  );
                })
              )}
              {entries.length ? (
                <div className="foot">
                  <span>
                    {sum.folders} {sum.folders === 1 ? 'folder' : 'folders'} · {sum.files}{' '}
                    {sum.files === 1 ? 'file' : 'files'} · {bytes(sum.bytes)}
                  </span>
                  <span className="grow" />
                  <span>Folders first</span>
                </div>
              ) : null}
            </div>
          </div>
        </ContextMenu>
        {can(s, 'files.create') && list.data?.writable !== false ? (
          <div className="drop">
            <Icon name="upload" size={16} />
            Drop files here to upload to {here}
          </div>
        ) : null}
        {picked.length ? (
          <div className="selpop" role="toolbar" aria-label={`${picked.length} selected`}>
            <span className="cnt">
              {picked.length} selected
              <IconButton icon="x" label="Clear selection" onClick={() => setSel(new Set())} />
            </span>
            <span className="sep" />
            {can(s, 'files.read-content') ? (
              <Button
                variant="ghost"
                icon="download"
                aria-label="Download"
                onClick={() => void download(picked)}
              >
                <span className="lbl">Download</span>
              </Button>
            ) : null}
            {can(s, 'files.update') ? (
              <Button
                variant="ghost"
                icon="arrr"
                aria-label="Move"
                onClick={() => setDialog({ kind: 'move', names: picked.map((e) => e.name) })}
              >
                <span className="lbl">Move</span>
              </Button>
            ) : null}
            {can(s, 'files.read-content') ? (
              <Button
                variant="ghost"
                icon="copy"
                aria-label="Copy to other servers"
                onClick={() => setDialog({ kind: 'copy-to', names: picked.map((e) => e.name) })}
              >
                <span className="lbl">Copy to…</span>
              </Button>
            ) : null}
            {can(s, 'files.archive') ? (
              <Button
                variant="ghost"
                icon="box"
                aria-label="Archive"
                onClick={() => void archive(picked.map((e) => e.name))}
              >
                <span className="lbl">Archive</span>
              </Button>
            ) : null}
            {can(s, 'files.delete') ? (
              <>
                <span className="sep" />
                <Button
                  variant="ghost"
                  className="dng"
                  icon="trash"
                  aria-label="Delete"
                  onClick={() => setDialog({ kind: 'delete', names: picked.map((e) => e.name) })}
                >
                  <span className="lbl">Delete</span>
                </Button>
              </>
            ) : null}
            <Kbd keys="Esc" />
          </div>
        ) : null}
      </div>
      <Side s={s} go={go} home={home} />
      <CopyToServersDialog
        s={s}
        dir={dir}
        names={dialog?.kind === 'copy-to' ? dialog.names : []}
        open={dialog?.kind === 'copy-to'}
        onClose={() => setDialog(null)}
      />
      <NameDialog
        open={ask !== null || dialog?.kind === 'rename' || dialog?.kind === 'move'}
        mode={ask ?? (dialog?.kind === 'rename' ? 'rename' : 'move')}
        dir={dir}
        initial={dialog?.kind === 'rename' ? dialog.e.name : dialog?.kind === 'move' ? dir : ''}
        taken={new Set(all.map((e) => e.name))}
        count={dialog?.kind === 'move' ? dialog.names.length : 1}
        onClose={() => {
          setAsk(null);
          setDialog(null);
        }}
        onSubmit={async (value) => {
          if (ask === 'folder') await files.mkdir(id, dir, value.trim());
          else if (ask === 'file') await writeText(id, join(dir, value.trim()), '');
          else if (dialog?.kind === 'rename') {
            const r = await files.rename(id, dir, [{ from: dialog.e.name, to: value.trim() }]);
            if (!r.renamed) throw new Error('It may have been moved or deleted.');
          } else if (dialog?.kind === 'move') {
            const to = norm(value);
            const r = await files.rename(
              id,
              '/',
              dialog.names.map((n) => ({ from: join(dir, n).slice(1), to: join(to, n).slice(1) })),
            );
            if (r.renamed < dialog.names.length)
              throw new Error(`Moved ${r.renamed} of ${dialog.names.length}.`);
            setSel(new Set());
          }
          toast({
            title:
              ask === 'folder'
                ? 'Folder created'
                : ask === 'file'
                  ? 'File created'
                  : dialog?.kind === 'rename'
                    ? 'Renamed'
                    : 'Moved',
            tone: 'ok',
          });
          await refresh();
          if (ask === 'file') {
            const name = value.trim();
            setAsk(null);
            setDialog({ kind: 'edit', name });
            return;
          }
          setAsk(null);
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={
          dialog?.kind === 'delete'
            ? dialog.names.length === 1
              ? `Delete ${dialog.names[0]}?`
              : `Delete ${dialog.names.length} items?`
            : ''
        }
        description="They go to the Trash, where you can restore them until the panel empties it."
        icon="trash"
        tone="bad"
        confirmLabel="Delete"
        onConfirm={async () => {
          if (dialog?.kind !== 'delete') return;
          try {
            const r = await files.remove(id, dir, dialog.names);
            toast({
              title: r.entries.length
                ? `Moved ${r.deleted} to the Trash`
                : `Deleted ${r.deleted} ${r.deleted === 1 ? 'item' : 'items'}`,
              tone: 'ok',
            });
            setSel(new Set());
            setDialog(null);
            await refresh();
          } catch (e) {
            fail('Couldn’t delete')(e);
          }
        }}
      />
      {dialog?.kind === 'edit' ? (
        <EditDialog s={s} file={join(dir, dialog.name)} onClose={() => setDialog(null)} onSaved={refresh} />
      ) : null}
      <DbExplorer target={sqlite} canQuery={canSqlite} onClose={() => setSqlite(null)} />
    </div>
  );
}

/* ---------------- dialogs ---------------- */

/** True below 860px (the design system's phone width), live. */
function useNarrow(): boolean {
  const q = '(max-width: 860px)';
  const [m, setM] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return m;
}

/** New file / New folder for the Advanced view (Basic has its own, with rename and move). */
function NewDialog({
  s,
  dir,
  ask,
  setAsk,
  onCreated,
}: {
  s: ApiServer;
  dir: string;
  ask: null | 'folder' | 'file';
  setAsk: (v: null | 'folder' | 'file') => void;
  onCreated: (path: string, kind: 'file' | 'folder') => void;
}) {
  const list = useListing(s.uuid_short, dir, ask !== null);
  const refresh = useRefreshFiles(s.uuid_short);
  return (
    <NameDialog
      open={ask !== null}
      mode={ask ?? 'file'}
      dir={dir}
      initial=""
      taken={new Set((list.data?.entries ?? []).map((e) => e.name))}
      count={1}
      onClose={() => setAsk(null)}
      onSubmit={async (value) => {
        const name = value.trim();
        const kind = ask ?? 'file';
        if (kind === 'folder') await files.mkdir(s.uuid_short, dir, name);
        else await writeText(s.uuid_short, join(dir, name), '');
        toast({ title: kind === 'folder' ? 'Folder created' : 'File created', tone: 'ok' });
        await refresh();
        setAsk(null);
        onCreated(join(dir, name), kind);
      }}
    />
  );
}

function NameDialog({
  open,
  mode,
  dir,
  initial,
  taken,
  count,
  onClose,
  onSubmit,
}: {
  open: boolean;
  mode: 'folder' | 'file' | 'rename' | 'move';
  dir: string;
  initial: string;
  taken: Set<string>;
  count: number;
  onClose: () => void;
  onSubmit: (v: string) => Promise<void>;
}) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setV(initial);
      setErr(null);
    }
  }, [open, initial]);
  const move = mode === 'move';
  const check = (x: string) => {
    if (move) return norm(x) === norm(dir) ? 'Pick another folder.' : null;
    const e = nameError(x);
    if (e) return e;
    if (x.trim() !== initial && taken.has(x.trim())) return 'Something with that name is already here.';
    return null;
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad = check(v);
    if (bad) return setErr(bad);
    setBusy(true);
    try {
      await onSubmit(v);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const title =
    mode === 'folder'
      ? 'New folder'
      : mode === 'file'
        ? 'New file'
        : mode === 'rename'
          ? `Rename ${initial}`
          : count === 1
            ? 'Move 1 item'
            : `Move ${count} items`;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      icon={
        mode === 'folder' ? 'folderplus' : mode === 'file' ? 'fileplus' : mode === 'move' ? 'arrr' : 'edit'
      }
      context={<code className="mono">{dir}</code>}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="h0-name-form" busy={busy}>
            {mode === 'rename' ? 'Rename' : mode === 'move' ? 'Move' : 'Create'}
          </Button>
        </>
      }
    >
      <form id="h0-name-form" onSubmit={submit}>
        <Field
          label={move ? 'Move to folder' : 'Name'}
          error={err ?? undefined}
          hint={move ? 'A path from the top of the server, for example /plugins' : undefined}
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              autoFocus
              mono={move}
              value={v}
              invalid={!!err}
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

/** Plain-text edit dialog for Basic (Advanced gets the full editor). Ctrl+S saves. */
function EditDialog({
  s,
  file,
  onClose,
  onSaved,
}: {
  s: ApiServer;
  file: string;
  onClose: () => void;
  onSaved: () => unknown;
}) {
  const q = useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'contents', file],
    queryFn: () => readText(s.uuid_short, file),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leave, setLeave] = useState(false);
  const value = text ?? q.data ?? '';
  const dirty = text !== null && text !== (q.data ?? '');
  const writable = can(s, 'files.create');
  const save = async () => {
    if (!dirty || !writable) return;
    setBusy(true);
    try {
      await writeText(s.uuid_short, file, value);
      toast({ title: `Saved ${baseName(file)}`, tone: 'ok' });
      await q.refetch();
      setText(null);
      void onSaved();
    } catch (e) {
      fail('Couldn’t save')(e);
    } finally {
      setBusy(false);
    }
  };
  const close = () => (dirty ? setLeave(true) : onClose());
  return (
    <>
      <RichDialog
        open
        onOpenChange={(o) => !o && close()}
        title={baseName(file)}
        icon="edit"
        context={<code className="mono">{file}</code>}
        size="xl"
        footerStart={
          writable ? (
            <span className="mute">
              <Kbd keys={['Ctrl', 'S']} /> saves
            </span>
          ) : (
            <span className="mute">Read only: you can’t change files on this server</span>
          )
        }
        footer={
          <>
            <Button variant="outline" onClick={close}>
              Close
            </Button>
            {writable ? (
              <Button variant="primary" onClick={() => void save()} disabled={!dirty} busy={busy}>
                Save
              </Button>
            ) : null}
          </>
        }
      >
        {q.isPending ? (
          <Skeleton w="100%" h={320} />
        ) : q.data === null ? (
          <EmptyState icon="x" title="Couldn’t open the file" small>
            It may have been moved, or it isn’t text.
          </EmptyState>
        ) : (
          <textarea
            className="inp mono h0-editor"
            aria-label={`Contents of ${baseName(file)}`}
            spellCheck={false}
            readOnly={!writable}
            value={value}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void save();
              }
            }}
          />
        )}
      </RichDialog>
      <ConfirmDialog
        open={leave}
        onOpenChange={setLeave}
        title={`Save changes to ${baseName(file)}?`}
        description="Your changes are lost if you don’t save them."
        tone="warn"
        confirmLabel="Don’t save"
        onConfirm={() => {
          setLeave(false);
          onClose();
        }}
      />
    </>
  );
}

/* ---------------- uploads ---------------- */

interface Up {
  name: string;
  done: number;
  total: number;
  state: 'running' | 'done' | 'error';
  error?: string;
}

function Uploads({ s, dir, list, onDone }: { s: ApiServer; dir: string; list: File[]; onDone: () => void }) {
  const [ups, setUps] = useState<Up[]>(() =>
    list.map((f) => ({ name: f.name, done: 0, total: f.size, state: 'running' })),
  );
  const refresh = useRefreshFiles(s.uuid_short);
  const ac = useRef(new AbortController());
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per batch
  useEffect(() => {
    const t = uploadTransport(s.uuid_short);
    let left = list.length;
    const set = (i: number, p: Partial<Up>) => setUps((u) => u.map((x, j) => (j === i ? { ...x, ...p } : x)));
    // three at a time keeps the node and the browser responsive
    const queue = list.map((f, i) => ({ f, i }));
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { f, i } = job;
        try {
          await uploadFile(t, {
            file: f,
            directory: dir,
            path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
            signal: ac.current.signal,
            onProgress: (done, total) => set(i, { done, total }),
          });
          set(i, { state: 'done', done: f.size });
        } catch (e) {
          set(i, { state: 'error', error: (e as Error).message });
        }
        left--;
      }
    };
    void Promise.all([worker(), worker(), worker()]).then(() => {
      void refresh();
      if (left === 0) setTimeout(() => setUps((u) => (u.every((x) => x.state === 'done') ? [] : u)), 2500);
    });
    return () => ac.current.abort();
  }, []);
  useEffect(() => {
    if (ups.length === 0) onDone();
  }, [ups.length, onDone]);
  if (!ups.length) return null;
  const running = ups.filter((u) => u.state === 'running').length;
  const failed = ups.filter((u) => u.state === 'error').length;
  return (
    <div className="card h0-ups" aria-live="polite">
      <div className="h0-ups-h">
        <b>
          {running
            ? `Uploading ${running} of ${ups.length} to ${dir}`
            : failed
              ? `${failed} of ${ups.length} didn’t upload`
              : `Uploaded ${ups.length} to ${dir}`}
        </b>
        {running ? (
          <Button variant="outline" size="sm" onClick={() => ac.current.abort()}>
            Cancel
          </Button>
        ) : (
          <IconButton icon="x" label="Close" onClick={() => setUps([])} />
        )}
      </div>
      {ups.map((u, i) => (
        <ProgressBar
          // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat across folders
          key={i}
          title={u.name}
          value={u.total ? (u.done / u.total) * 100 : 100}
          state={u.state}
          detail={u.state === 'error' ? u.error : `${bytes(u.done)} of ${bytes(u.total)}`}
        />
      ))}
    </div>
  );
}

/* ---------------- trash ---------------- */

function TrashView({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const t = useTrash(id, true);
  const refresh = useRefreshFiles(id);
  const [empty, setEmpty] = useState(false);
  const list = t.data?.data ?? [];
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast({ title: ok, tone: 'ok' });
      await refresh();
    } catch (e) {
      fail('That didn’t work')(e);
    }
  };
  return (
    <div className="card ftbl h0-trash">
      <div className="tbl">
        <div className="tr h">
          <span />
          <span>Name</span>
          <span>Size</span>
          <span>Deleted</span>
          <span>
            {list.length ? (
              <Button variant="outline" size="sm" onClick={() => setEmpty(true)}>
                Empty trash
              </Button>
            ) : null}
          </span>
        </div>
        {t.isPending ? (
          <div className="tr">
            <span />
            <Skeleton w="50%" h={14} />
          </div>
        ) : list.length === 0 ? (
          <div className="h0-fm-empty">
            <EmptyState icon="trash" title="The trash is empty" small>
              Deleted files wait here before they’re gone for good.
            </EmptyState>
          </div>
        ) : (
          list.map((x) => (
            <div key={x.uuid} className="tr">
              <span className="nm2">
                {x.directory ? (
                  <span className="fo" aria-hidden="true">
                    <Icon name="folder" size={14} />
                  </span>
                ) : (
                  <span className={`ft ${badge({ name: x.name, directory: false })?.cls}`} aria-hidden="true">
                    {badge({ name: x.name, directory: false })?.letter}
                  </span>
                )}
              </span>
              <span className="nm2">
                <span>
                  {x.name}
                  <small className="mute"> · {x.path}</small>
                </span>
              </span>
              <span className="mute">{bytes(x.size)}</span>
              <span className="mute">{ago(x.deleted)}</span>
              <span className="acts" style={{ opacity: 1 }}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void act(() => files.restore(id, [x.uuid]), `Restored ${x.name}`)}
                >
                  Restore
                </Button>
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${x.name}`} />}
                  items={[
                    {
                      label: 'Delete forever',
                      icon: 'trash',
                      danger: true,
                      onSelect: () => void act(() => files.purge(id, [x.uuid]), `Deleted ${x.name} for good`),
                    },
                  ]}
                />
              </span>
            </div>
          ))
        )}
      </div>
      <ConfirmDialog
        open={empty}
        onOpenChange={setEmpty}
        title="Empty the trash?"
        description={`${list.length} ${list.length === 1 ? 'item is' : 'items are'} deleted for good. This can’t be undone.`}
        icon="trash"
        tone="bad"
        confirmLabel="Empty trash"
        typeToConfirm="empty"
        onConfirm={() => {
          setEmpty(false);
          void act(() => files.purge(id, 'all'), 'Trash emptied');
        }}
      />
    </div>
  );
}

/* ---------------- side column ---------------- */

const KIND_LABEL = { worlds: 'Worlds', plugins: 'Plugins', logs: 'Logs', other: 'Other' } as const;

function Side({ s, go, home }: { s: ApiServer; go: (p: string) => void; home: string }) {
  const id = s.uuid_short;
  const sizes = useDirSizes(id, can(s, 'files.read'));
  const top = useListing(id, home, can(s, 'files.read'));
  const account = useAccount();
  const [sftp, setSftp] = useState(false);
  const limit = s.limits.disk * MiB;
  const d = sizes.data;
  const split = d ? storageSplit(d.children ?? [], d.files_size ?? 0) : null;
  const used = d?.size ?? 0;
  const names = new Set((top.data?.entries ?? []).map((e) => e.name));
  // sizes are known for the server's top level only
  const sizeOf = (n: string) => {
    if (home !== '/') return null;
    const c = d?.children?.find((x) => x.name === n);
    return c ? bytes(c.size) : null;
  };
  // plugin and mod counts and the newest log come from those folders' listings (cached, shared with the browser)
  const plugins = useListing(id, join(home, 'plugins'), names.has('plugins'));
  const mods = useListing(id, join(home, 'mods'), names.has('mods'));
  const logs = useListing(id, join(home, 'logs'), names.has('logs'));
  const latest = logs.data?.entries.find((e) => e.name === 'latest.log');
  const count = (l: typeof plugins) => (l.data ? jarCount(l.data.entries) : null);
  const quick = [
    names.has('plugins') && {
      name: 'plugins',
      path: join(home, 'plugins'),
      sub: countLine(count(plugins), 'plugin', 'plugins', sizeOf('plugins')) ?? 'Plugins and their settings',
      icon: 'plug' as const,
    },
    names.has('mods') && {
      name: 'mods',
      path: join(home, 'mods'),
      sub: countLine(count(mods), 'mod', 'mods', sizeOf('mods')) ?? 'Mods',
      icon: 'plug' as const,
    },
    names.has('world') && {
      name: 'world',
      path: join(home, 'world'),
      sub: sizeOf('world') ? `Overworld · ${sizeOf('world')}` : 'Overworld',
      icon: 'globe' as const,
    },
    names.has('logs') && {
      name: 'logs',
      path: join(home, 'logs'),
      sub: latest
        ? `latest.log · ${ago(latest.modified)}`
        : sizeOf('logs')
          ? `Older logs · ${sizeOf('logs')}`
          : 'latest.log and older logs',
      icon: 'list' as const,
    },
  ].filter(Boolean) as {
    name: string;
    path: string;
    sub: string;
    icon: 'plug' | 'globe' | 'list';
  }[];
  // server.properties opens in Settings › Game settings, where its fields are edited (not as a raw file)
  const props = names.has('server.properties');
  const events = useFileEvents(s);
  const user = account.data?.username;
  const host = s.sftp_host ? `sftp://${s.sftp_host}:${s.sftp_port}` : null;
  const username = user ? `${user}.${s.uuid_short}` : '';
  return (
    <div>
      <div className="side-h">
        <h3>Storage</h3>
      </div>
      {split ? (
        <div className="fm-st">
          <div className="fst-t">
            <b>{bytes(used)}</b>
            <small>{limit ? `of ${bytes(limit)} · ${Math.round((used / limit) * 100)} %` : 'no limit'}</small>
          </div>
          <div
            className="sbar"
            role="img"
            aria-label={(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[])
              .map((k) => `${KIND_LABEL[k]} ${bytes(split[k])}`)
              .join(', ')}
          >
            {(['worlds', 'plugins', 'logs', 'other'] as const).map((k, i) => (
              <i key={k} className={`k${i + 1}`} style={{ flex: split[k] }} />
            ))}
            <i style={{ flex: limit ? Math.max(0, limit - used) : 0 }} />
          </div>
          <ul>
            {(['worlds', 'plugins', 'logs', 'other'] as const).map((k, i) => (
              <li key={k}>
                <i className={`k${i + 1}`} />
                {KIND_LABEL[k]}
                <em>{bytes(split[k])}</em>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Skeleton w="100%" h={84} r={12} />
      )}

      {quick.length || props ? (
        <>
          <div className="side-h">
            <h3>Quick access</h3>
          </div>
          <div className="igrp">
            {quick.map((x) => (
              <a
                key={x.name}
                className="irow sm"
                href={`?path=${encodeURIComponent(x.path)}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(x.path);
                }}
              >
                <span className="irow-m">
                  <Icon name={x.icon} size={16} />
                </span>
                <span className="irow-c">
                  <b>{x.name}</b>
                  <small>{x.sub}</small>
                </span>
                <span className="irow-a">
                  <Icon name="chevr" size={14} />
                </span>
              </a>
            ))}
            {props ? (
              <Link className="irow sm" to="/servers/$id/settings" params={{ id }} hash="configuration">
                <span className="irow-m">
                  <Icon name="gear" size={16} />
                </span>
                <span className="irow-c">
                  <b>server.properties</b>
                  <small>Opens in Game settings</small>
                </span>
                <span className="irow-a">
                  <Icon name="chevr" size={14} />
                </span>
              </Link>
            ) : null}
          </div>
        </>
      ) : null}

      {can(s, 'activity.read') ? (
        <>
          <div className="side-h">
            <h3>Recent changes</h3>
            <Link to="/servers/$id/activity" params={{ id }}>
              Activity
            </Link>
          </div>
          {events.data?.length ? (
            <div className="kvl">
              {events.data.slice(0, 3).map((a) => (
                <div key={`${a.event}-${a.created}`} className="ev">
                  <span
                    className={`dot${/delete/.test(a.event) ? ' error' : /write|create|upload/.test(a.event) ? ' running' : ''}`}
                  />
                  <div className="grow">
                    {(() => {
                      const f = fileEvent(a.event, a.data);
                      const who = a.user?.username ?? 'The system';
                      return f ? (
                        <>
                          {`${who} ${f.verb} ${f.what}`}
                          <small>{f.where}</small>
                        </>
                      ) : (
                        `${who}: ${eventLabel(a.event)}`
                      );
                    })()}
                  </div>
                  <time dateTime={a.created}>{ago(a.created)}</time>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon="clock" title="No file changes yet" small />
          )}
        </>
      ) : null}

      {host && can(s, 'files.sftp') ? (
        <>
          <div className="side-h">
            <h3>SFTP</h3>
            <button type="button" className="h0-linkbtn" onClick={() => setSftp(true)}>
              How to connect
            </button>
          </div>
          <div className="fm-sftp">
            <div className="r2">
              <small>Host</small>
              <code className="mono">{host}</code>
              <IconButton icon="copy" label="Copy host" onClick={() => copy(host, 'Host')} />
            </div>
            <div className="r2">
              <small>Username</small>
              <code className="mono">{username}</code>
              <IconButton icon="copy" label="Copy username" onClick={() => copy(username, 'Username')} />
            </div>
            <Button variant="outline" icon="plug" className="wfull" onClick={() => setSftp(true)}>
              Connect over SFTP
            </Button>
          </div>
          <RichDialog
            open={sftp}
            onOpenChange={setSftp}
            title="Connect over SFTP"
            icon="key"
            size="md"
            footer={
              <>
                <Button variant="outline" onClick={() => setSftp(false)}>
                  Close
                </Button>
                <a
                  className="pbtn wh"
                  href={`sftp://${encodeURIComponent(username)}@${s.sftp_host}:${s.sftp_port}`}
                >
                  Open in my SFTP app
                </a>
              </>
            }
          >
            <p>
              Use an SFTP app such as FileZilla or WinSCP with these details. Your password is your panel
              password.
            </p>
            <div className="fm-sftp">
              <div className="r2">
                <small>Host</small>
                <code className="mono">{s.sftp_host}</code>
                <IconButton icon="copy" label="Copy host" onClick={() => copy(s.sftp_host ?? '', 'Host')} />
              </div>
              <div className="r2">
                <small>Port</small>
                <code className="mono">{s.sftp_port}</code>
                <IconButton icon="copy" label="Copy port" onClick={() => copy(String(s.sftp_port), 'Port')} />
              </div>
              <div className="r2">
                <small>Username</small>
                <code className="mono">{username}</code>
                <IconButton icon="copy" label="Copy username" onClick={() => copy(username, 'Username')} />
              </div>
            </div>
          </RichDialog>
        </>
      ) : null}
    </div>
  );
}

/** The path strip: from the game root ("Game files") on instance servers when inside it, else from "/". */
function pathCrumbs(dir: string, home: string) {
  const base = home !== '/' && (dir === home || dir.startsWith(`${home}/`)) ? home : '/';
  const rel = base === '/' ? dir : dir.slice(base.length) || '/';
  return crumbs(rel, base === '/' ? 'Files' : 'Game files').map((c) => ({
    label: c.label,
    path: base === '/' ? c.path : join(base, c.path),
  }));
}

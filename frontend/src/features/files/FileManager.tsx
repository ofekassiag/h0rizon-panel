import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { confirmDialog, formDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { usePublicSettings, useServer, useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import {
  basename,
  extension,
  isArchive,
  join,
  normalize,
  parent,
  segments,
  urlPath,
  validateName,
  validatePath,
} from '@/lib/paths';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { vscodeUrl } from '@/lib/vscode';
import { toast, toastError } from '@/stores/toast';
import { backgroundable, type FileEntry, fileApi, type SortMode, useDirectory, useFileOp } from './api';
import { useFileClipboard } from './clipboard';
import { DiskMeter, SpacePanel } from './DiskUsage';
import { draftNames } from './drafts';
import { FileDetails } from './FileDetails';
import { FileSearch } from './FileSearch';
import { gunzipSupported, isGzLog } from './gzlog';
import { IncompleteUploads, type PartialUpload } from './IncompleteUploads';
import { imageType } from './imageType';
import { MassRename } from './MassRename';
import { OperationsPanel } from './OperationsPanel';
import {
  ARCHIVE_FORMATS,
  type ArchiveFormat,
  archiveName,
  copyName,
  defaultArchiveName,
  extFor,
} from './ops';
import { isSqlite } from './sqlite';
import { UploadPanel } from './UploadPanel';
import { useUploads } from './uploads';

const FileEditor = lazy(() => import('./FileEditor'));
const SqliteViewer = lazy(() => import('./SqliteViewer'));
const LinesViewer = lazy(() => import('./LinesViewer'));
const ImageViewer = lazy(() => import('./ImageViewer'));
const GzLogViewer = lazy(() => import('./GzLogViewer'));

const TEXT_EXT = new Set([
  'txt',
  'log',
  'properties',
  'yml',
  'yaml',
  'json',
  'json5',
  'toml',
  'cfg',
  'conf',
  'ini',
  'md',
  'sh',
  'env',
  'xml',
  'csv',
  'mcmeta',
  'lang',
  'js',
  'ts',
  'py',
  'sk',
  'secret',
  'list',
]);

function iconFor(e: FileEntry): IconName {
  if (e.directory) return 'folder';
  if (isArchive(e.name)) return 'box';
  return 'file';
}

export function isEditable(e: FileEntry): boolean {
  return e.file && (e.editable || TEXT_EXT.has(extension(e.name)));
}

/** Internal drag type for moving entries by drag and drop (distinct from OS file drops = uploads). */
export const DRAG_TYPE = 'application/x-h0rizon-files';
/** A drop of `names` (from `dir`) onto `dest` is a real move: not the same folder, not into itself. */
export function canDropInto(dir: string, names: string[], dest: string): boolean {
  if (!names.length || normalize(dest) === normalize(dir)) return false;
  return names.every((n) => {
    const src = join(dir, n);
    return dest !== src && !dest.startsWith(`${src}/`);
  });
}

const canQuerySqlite = (s: ApiServer) => can(s, 'files.read-content') && can(s, 'files.query-raw');

function useFileRoute() {
  const params = useParams();
  const dir = normalize(params['*'] ?? '');
  return { id: params.id ?? '', dir };
}

export function FileManager() {
  const { id, dir } = useFileRoute();
  const [search] = useSearchParams();
  const server = useServer(id);
  const edit = search.get('edit');
  const sqlite = search.get('sqlite');
  const linesPath = search.get('lines');
  const imagePath = search.get('image');
  const gzPath = search.get('gz');

  if (server.isPending)
    return (
      <Loading>
        <Skeleton w={240} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (server.data.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Files are locked until it is unsuspended.</span>
      </div>
    );
  if (!can(server.data, 'files.read'))
    return <EmptyState>You don't have permission to view files on this server.</EmptyState>;

  if (linesPath && can(server.data, 'files.read-content'))
    return (
      <Suspense
        fallback={
          <Loading label="Loading file">
            <Skeleton h={420} r={14} />
          </Loading>
        }
      >
        <LinesViewer serverId={id} path={normalize(linesPath)} />
      </Suspense>
    );
  if (gzPath && can(server.data, 'files.read-content'))
    return (
      <Suspense
        fallback={
          <Loading label="Loading log">
            <Skeleton h={420} r={14} />
          </Loading>
        }
      >
        <GzLogViewer key={gzPath} serverId={id} path={normalize(gzPath)} />
      </Suspense>
    );
  if (imagePath && can(server.data, 'files.read-content'))
    return (
      <Suspense
        fallback={
          <Loading label="Loading image">
            <Skeleton h={420} r={14} />
          </Loading>
        }
      >
        <ImageViewer key={imagePath} serverId={id} path={normalize(imagePath)} />
      </Suspense>
    );
  if (sqlite && canQuerySqlite(server.data))
    return (
      <Suspense
        fallback={
          <Loading label="Loading database">
            <Skeleton h={420} r={14} />
          </Loading>
        }
      >
        <SqliteViewer serverId={id} path={normalize(sqlite)} />
      </Suspense>
    );
  if (edit)
    return (
      <Suspense
        fallback={
          <Loading label="Loading editor">
            <Skeleton h={420} r={14} />
          </Loading>
        }
      >
        <FileEditor
          serverId={id}
          path={normalize(edit)}
          canWrite={can(server.data, 'files.create')}
          line={Number(search.get('line')) || undefined}
        />
      </Suspense>
    );
  return <Browser server={server.data} dir={dir} />;
}

const SORTS: { key: 'name' | 'size' | 'modified'; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'size', label: 'Size' },
  { key: 'modified', label: 'Modified' },
];

function Browser({ server, dir }: { server: ApiServer; dir: string }) {
  const id = server.uuid;
  const nav = useNavigate();
  const base = `/servers/${id}/files`;
  const [sort, setSort] = useState<SortMode>('name_asc');
  const [filter, setFilter] = useState('');
  const [searching, setSearching] = useState(false);
  const [space, setSpace] = useState(false);
  const [bulkRename, setBulkRename] = useState<string[] | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const q = useDirectory(id, dir, sort);
  const addUploads = useUploads((s) => s.add);
  const uploadItems = useUploads((s) => s.items);

  const others = useServers();
  const maxView = usePublicSettings().data?.server.max_file_manager_view_size ?? 10 * 1024 * 1024;
  // unsaved editor drafts in this folder (one localStorage scan per render)
  const drafts = draftNames(id, dir);
  const perms = {
    create: can(server, 'files.create'),
    update: can(server, 'files.update'),
    del: can(server, 'files.delete'),
    archive: can(server, 'files.archive'),
    readContent: can(server, 'files.read-content'),
    sqlite: canQuerySqlite(server),
  };

  const entries = useMemo(() => {
    const all = q.data?.pages.flatMap((p) => p.entries.data) ?? [];
    const f = filter.trim().toLowerCase();
    const list = f ? all.filter((e) => e.name.toLowerCase().includes(f)) : all;
    // folders first (server sorts within the page; keep its order otherwise)
    return [...list.filter((e) => e.directory), ...list.filter((e) => !e.directory)] as FileEntry[];
  }, [q.data, filter]);
  const total = q.data?.pages[0]?.entries.total ?? 0;
  /** Every loaded name in the folder, ignoring the text filter (clash checks must not use the filtered list). */
  const allNames = useMemo(
    () => new Set((q.data?.pages ?? []).flatMap((pg) => pg.entries.data.map((e) => e.name))),
    [q.data],
  );
  const targetsTaken = async (names: string[]) => {
    const hits = await Promise.all(
      names.map((n) =>
        api
          .POST('/api/client/servers/{server}/files/stat', {
            params: { path: { server: id } },
            body: { root: dir, files: [n] },
          })
          .then((r) => (r.response.ok && (r.data?.entries?.length ?? 0) > 0 ? n : null))
          .catch(() => null),
      ),
    );
    return hits.filter((x): x is string => !!x);
  };
  const writable = q.data?.pages[0]?.is_filesystem_writable ?? true;

  const go = (path: string) => {
    setSelected(new Set());
    nav(`${base}${urlPath(path)}`);
  };
  /** In-app URL that opens an entry, or null when opening means downloading. */
  const hrefFor = (e: FileEntry): string | null => {
    const at = `${base}${urlPath(dir)}`;
    const full = encodeURIComponent(join(dir, e.name));
    if (e.directory) return `${base}${urlPath(join(dir, e.name))}`;
    if (isSqlite(e.name, e.mime) && perms.sqlite) return `${at}?sqlite=${full}`;
    if (imageType(e.name) && perms.readContent && e.size <= maxView) return `${at}?image=${full}`;
    if (isGzLog(e.name) && perms.readContent && e.size <= maxView && gunzipSupported())
      return `${at}?gz=${full}`;
    if (isEditable(e) && perms.readContent && e.size > maxView) return `${at}?lines=${full}`;
    if (isEditable(e) && perms.readContent) return `${at}?edit=${full}`;
    return null;
  };
  const openEntry = (e: FileEntry) => {
    if (e.directory) return go(join(dir, e.name));
    const href = hrefFor(e);
    if (href) return nav(href);
    void download([e]);
  };

  const refresh = () => q.refetch();
  const after = (msg: string | null) => (_: unknown) => msg;

  const mkdir = useFileOp(
    id,
    (name: string) => fileApi.mkdir(id, dir, name),
    (n) => `Created ${n}`,
  );
  const rename = useFileOp(
    id,
    (a: { from: string; to: string }) => fileApi.rename(id, dir, [a]),
    after('Renamed'),
  );
  const renameMany = useFileOp(
    id,
    (pairs: { from: string; to: string }[]) => fileApi.rename(id, dir, pairs),
    (pairs) => `Renamed ${pairs.length} item${pairs.length > 1 ? 's' : ''}`,
  );
  const move = useFileOp(
    id,
    (a: { names: string[]; dest: string }) =>
      fileApi.rename(
        id,
        '/',
        a.names.map((n) => ({ from: join(dir, n).slice(1), to: join(a.dest, n).slice(1) })),
      ),
    (a) => `Moved ${a.names.length} item${a.names.length > 1 ? 's' : ''}`,
  );
  const [dropAt, setDropAt] = useState<string | null>(null);
  const canDrag = perms.update && writable;
  const dragStart = (e: React.DragEvent, name: string) => {
    const names = selected.has(name) ? [...selected] : [name];
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ dir, names }));
    e.dataTransfer.effectAllowed = 'move';
  };
  /** Props that make an element a drop target for moving into `dest`. */
  const dropProps = (dest: string) =>
    canDrag
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            if (dropAt !== dest) setDropAt(dest);
          },
          onDragLeave: () => setDropAt((d) => (d === dest ? null : d)),
          onDrop: (e: React.DragEvent) => {
            const raw = e.dataTransfer.getData(DRAG_TYPE);
            if (!raw) return;
            e.preventDefault();
            e.stopPropagation();
            setDropAt(null);
            try {
              const d = JSON.parse(raw) as { dir: string; names: string[] };
              if (d.dir === dir && canDropInto(dir, d.names, dest)) {
                move.mutate({ names: d.names, dest });
                setSelected(new Set());
              }
            } catch {
              /* not ours */
            }
          },
        }
      : {};
  const clip = useFileClipboard((c) => c.clip);
  const setClip = useFileClipboard((c) => c.set);
  const myClip = clip && clip.serverId === id ? clip : null;
  const clipTo = (mode: 'cut' | 'copy', names: string[]) => {
    if (!names.length) return;
    setClip({ serverId: id, mode, dir, names });
    toast(
      `${names.length} item${names.length > 1 ? 's' : ''} ${mode === 'cut' ? 'cut' : 'copied'}. Open a folder and paste.`,
    );
  };
  const pasteBlocked = !myClip
    ? 'Nothing to paste'
    : !writable
      ? 'This folder is read-only'
      : myClip.mode === 'cut'
        ? !perms.update
          ? "You can't move files"
          : !canDropInto(myClip.dir, myClip.names, dir)
            ? 'Pick another folder'
            : null
        : !perms.create
          ? "You can't create files"
          : normalize(myClip.dir) === normalize(dir) || !canDropInto(myClip.dir, myClip.names, dir)
            ? 'Pick another folder'
            : null;
  const paste = async () => {
    if (!myClip || pasteBlocked) return pasteBlocked && toastError(pasteBlocked);
    const pairs = myClip.names.map((n) => ({
      from: join(myClip.dir, n).slice(1),
      to: join(dir, n).slice(1),
    }));
    try {
      if (myClip.mode === 'cut') {
        await fileApi.rename(id, '/', pairs);
        toast(`Moved ${pairs.length} item${pairs.length > 1 ? 's' : ''} here`);
        setClip(null);
      } else {
        const r = await fileApi.copyMany(id, pairs);
        if (!r.response.ok)
          throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
        const skipped = (r.data as { skipped?: unknown[] } | undefined)?.skipped?.length ?? 0;
        toast(
          `${r.response.status === 202 ? 'Copying in the background' : `Copied ${pairs.length - skipped}`}${skipped ? `, ${skipped} skipped (already here)` : ''}`,
        );
      }
      void refresh();
    } catch (e) {
      toastError(e instanceof ApiError ? e.messages.join(' ') || 'Paste failed' : 'Paste failed');
    }
  };

  const remove = useFileOp(
    id,
    (a: { names: string[]; permanent: boolean }) => fileApi.remove(id, dir, a.names, a.permanent),
    (a) => `Deleted ${a.names.length} item${a.names.length > 1 ? 's' : ''}`,
  );
  const compress = useFileOp(
    id,
    (a: { names: string[]; format: ArchiveFormat; name: string }) =>
      backgroundable(fileApi.compress(id, dir, a.names, a.format, a.name)),
    (_a, r) => (r === 'background' ? 'Archiving in the background…' : 'Archive created'),
  );
  const decompress = useFileOp(
    id,
    (name: string) => backgroundable(fileApi.decompress(id, dir, name)),
    (_a, r) => (r === 'background' ? 'Extracting in the background…' : 'Extracted'),
  );

  const extractTo = useFileOp(
    id,
    (a: { name: string; dest: string }) =>
      backgroundable(fileApi.decompressTo(id, a.dest, join(dir, a.name))),
    (a, r) =>
      r === 'background' ? `Extracting into ${a.dest} in the background…` : `Extracted into ${a.dest}`,
  );
  const askExtractTo = async (name: string) => {
    const dest = await promptDialog({
      title: `Extract ${name}`,
      message: 'Folder to extract into, from the server root.',
      confirmLabel: 'Extract',
      input: {
        label: 'Destination folder',
        value: dir,
        validate: (v) => (!v.trim() ? 'Enter a folder.' : v.includes('\0') ? 'Invalid path.' : null),
      },
    });
    if (dest) extractTo.mutate({ name, dest: normalize(dest) });
  };

  const download = useCallback(
    async (list: FileEntry[]) => {
      if (!list.length) return;
      try {
        const onlyFile = list.length === 1 && list[0]?.file;
        const url = await fileApi.downloadUrl(
          id,
          dir,
          list.map((e) => e.name),
          !onlyFile,
        );
        // Signed Wings URL (short-lived JWT); navigating triggers the browser download.
        const a = document.createElement('a');
        a.href = url;
        a.rel = 'noopener';
        a.click();
        if (!onlyFile) toast('Preparing archive download…');
      } catch (e) {
        toastError(e instanceof ApiError ? e.message : 'Download failed');
      }
    },
    [id, dir],
  );

  const newFolder = async () => {
    const name = await promptDialog({
      title: 'New folder',
      confirmLabel: 'Create',
      input: { label: 'Folder name', validate: validateName },
    });
    if (name) mkdir.mutate(name);
  };
  /** Calagopus "File from Pull": the node downloads the URL itself (background operation, WS `operation completed`). */
  const pullFromUrl = async () => {
    const url = await promptDialog({
      title: 'Download from URL',
      message:
        'The server downloads the file directly. Private and local network addresses are blocked by the node.',
      confirmLabel: 'Next',
      input: {
        label: 'File URL',
        placeholder: 'https://example.com/plugin.jar',
        validate: (v) => {
          try {
            const u = new URL(v.trim());
            return u.protocol === 'https:' || u.protocol === 'http:' ? null : 'Use an http(s) URL.';
          } catch {
            return 'Enter a full URL.';
          }
        },
      },
    });
    if (!url) return;
    let suggested = '';
    let size: number | null | undefined = null;
    try {
      const q = await unwrap(
        api.POST('/api/client/servers/{server}/files/pull/query', {
          params: { path: { server: id } },
          body: { url: url.trim() },
        }),
      );
      suggested = q.query_result.file_name ?? '';
      size = q.query_result.file_size;
    } catch (e) {
      return toastError(e instanceof ApiError ? e.message : 'Could not reach that URL');
    }
    const name = await promptDialog({
      title: 'Save as',
      message: size ? `Size: ${bytes(size)}` : 'Size unknown.',
      confirmLabel: 'Download',
      input: {
        label: 'File name',
        value: suggested || basename(new URL(url.trim()).pathname) || 'download',
        validate: validateName,
        select: 'stem',
      },
    });
    if (!name) return;
    try {
      await unwrap(
        api.POST('/api/client/servers/{server}/files/pull', {
          params: { path: { server: id } },
          body: { url: url.trim(), root: dir, name, use_header: false, foreground: false },
        }),
      );
      toast(`Downloading ${name}… it appears when finished`);
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Download failed to start');
    }
  };

  const newFile = async () => {
    const name = await promptDialog({
      title: 'New file',
      confirmLabel: 'Create',
      input: { label: 'File name', placeholder: 'config.yml', validate: validateName },
    });
    if (!name) return;
    try {
      await fileApi.write(id, join(dir, name), '');
      nav(`${base}${urlPath(dir)}?edit=${encodeURIComponent(join(dir, name))}`);
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Could not create the file');
    }
  };
  const askRename = async (e: FileEntry) => {
    const to = await promptDialog({
      title: `Rename ${e.directory ? 'folder' : 'file'}`,
      confirmLabel: 'Rename',
      input: { label: 'New name', value: e.name, validate: validateName, select: 'stem' },
    });
    if (to && to !== e.name) rename.mutate({ from: e.name, to });
  };
  const askMove = async (names: string[]) => {
    const dest = await promptDialog({
      title: `Move ${names.length} item${names.length > 1 ? 's' : ''}`,
      message: 'Destination folder, from the server root.',
      confirmLabel: 'Move',
      input: { label: 'Destination', value: parent(dir) === dir ? '/' : dir, validate: validatePath },
    });
    if (dest && normalize(dest) !== dir) {
      move.mutate({ names, dest: normalize(dest) });
      setSelected(new Set());
    }
  };
  const askCompress = async (names: string[]) => {
    const res = await formDialog({
      title: names.length === 1 ? `Compress ${names[0]}` : `Compress ${names.length} items`,
      confirmLabel: 'Compress',
      input: {
        label: 'Archive name',
        placeholder: 'Leave empty for a dated name',
        validate: (v) => (v.trim() ? validateName(v) : null),
      },
      choice: {
        label: 'Format',
        value: 'tar_gz',
        options: ARCHIVE_FORMATS.map((f) => ({ value: f.value, label: f.ext })),
      },
      hint: (v, f) => `Creates ${join(dir, v ? archiveName(v, f) : defaultArchiveName(extFor(f)))}`,
    });
    if (!res) return;
    compress.mutate({ names, format: res.choice as ArchiveFormat, name: archiveName(res.value, res.choice) });
    setSelected(new Set());
  };
  const runCopy = async (path: string, destination: string, overwrite: boolean): Promise<void> => {
    try {
      const r = await backgroundable(fileApi.copy(id, path, destination, overwrite));
      toast(r === 'background' ? 'Copying in the background…' : 'Copied');
      void refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !overwrite) {
        const ok = await confirmDialog({
          title: 'Already exists',
          message: `${destination} already exists. Replace it with the copy?`,
          confirmLabel: 'Replace',
          danger: true,
        });
        if (ok) return runCopy(path, destination, true);
        return;
      }
      toastError(err instanceof ApiError ? err.messages.join(' ') || 'Copy failed' : 'Copy failed');
    }
  };
  const askCopy = async (e: FileEntry) => {
    const dest = await promptDialog({
      title: `Copy ${e.name}`,
      message: 'A new name in this folder, or a full path starting with / to copy elsewhere.',
      confirmLabel: 'Copy',
      input: {
        label: 'Copy to',
        value: copyName(
          e.name,
          entries.map((x) => x.name),
          e.directory,
        ),
        select: 'stem',
        validate: (v) => (v.trim().startsWith('/') ? validatePath(v) : validateName(v)),
      },
    });
    if (!dest) return;
    const d = dest.startsWith('/') ? normalize(dest) : dest;
    if (d === e.name || d === join(dir, e.name)) return;
    await runCopy(join(dir, e.name), d, false);
  };
  const targets = (others.data?.data ?? []).filter(
    (s) => s.uuid !== id && !s.is_suspended && can(s, 'files.create'),
  );
  const askCopyRemote = async (names: string[]) => {
    const first = targets[0];
    if (!first) return;
    const res = await formDialog({
      title:
        names.length === 1
          ? `Copy ${names[0]} to another server`
          : `Copy ${names.length} items to another server`,
      confirmLabel: 'Copy',
      choice: {
        label: 'Server',
        value: first.uuid,
        options: targets.map((s) => ({ value: s.uuid, label: s.name })),
      },
      input: {
        label: 'Into folder',
        value: dir,
        validate: (v) => (!v.trim() ? 'Enter a folder.' : v.includes('\0') ? 'Invalid path.' : null),
      },
      checkbox: { label: 'Replace files that already exist there' },
      hint: (v, c) =>
        `Copies into ${targets.find((s) => s.uuid === c)?.name ?? 'the server'}:${normalize(v || '/')}`,
    });
    if (!res) return;
    try {
      const r = await fileApi.copyRemote(
        id,
        dir,
        names,
        res.choice,
        normalize(res.value || '/'),
        res.checked,
      );
      if (!r.response.ok)
        throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
      const skipped = (r.data as { skipped?: unknown[] } | undefined)?.skipped?.length ?? 0;
      toast(
        `${r.response.status === 202 ? 'Copying in the background' : 'Copied'}${skipped ? `, ${skipped} skipped (already there)` : ''}`,
      );
      setSelected(new Set());
    } catch (err) {
      toastError(err instanceof ApiError ? err.messages.join(' ') || 'Copy failed' : 'Copy failed');
    }
  };
  const askSymlink = async (e: FileEntry) => {
    const target = join(dir, e.name);
    const link = await formDialog({
      title: `Link to ${e.name}`,
      message: 'Creates a symbolic link in this folder that points to this entry.',
      confirmLabel: 'Create link',
      input: { label: 'Link name', value: `${e.name}-link`, validate: validateName, select: 'all' },
      hint: (v) => `${join(dir, v || '…')} → ${target}`,
    });
    if (!link) return;
    try {
      await fileApi.symlink(id, dir, link.value, target);
      toast(`Linked ${link.value}`);
      void refresh();
    } catch (err) {
      toastError(
        err instanceof ApiError
          ? err.messages.join(' ') || 'Could not create the link'
          : 'Could not create the link',
      );
    }
  };
  const askDelete = async (names: string[]) => {
    const res = await confirmDialog({
      title: names.length === 1 ? `Delete ${names[0]}?` : `Delete ${names.length} items?`,
      message: 'Deleted files go to the server trash unless you delete them permanently.',
      confirmLabel: 'Delete',
      danger: true,
      checkbox: { label: 'Delete permanently (skip trash)' },
    });
    if (res) {
      remove.mutate({ names, permanent: res.checked });
      setSelected(new Set());
    }
  };

  const uploadFiles = (files: FileList | File[] | null) => {
    const list = files ? [...files] : [];
    if (!list.length) return;
    if (!perms.create) return toastError("You don't have permission to upload files.");
    addUploads(id, dir, list, () => void refresh());
  };

  const rowMenu = (e: FileEntry): MenuEntry[] => [
    { type: 'item', label: 'Details', icon: 'help', onSelect: () => setDetails(e.name) },
    {
      type: 'item',
      label: e.directory
        ? 'Open'
        : isSqlite(e.name, e.mime) && perms.sqlite
          ? 'Browse database'
          : (imageType(e.name) || (isGzLog(e.name) && gunzipSupported())) &&
              perms.readContent &&
              e.size <= maxView
            ? 'View'
            : isEditable(e)
              ? 'Edit'
              : 'Download',
      icon: e.directory
        ? 'folder'
        : isSqlite(e.name, e.mime) && perms.sqlite
          ? 'list'
          : (imageType(e.name) || (isGzLog(e.name) && gunzipSupported())) &&
              perms.readContent &&
              e.size <= maxView
            ? 'search'
            : isEditable(e)
              ? 'edit'
              : 'download',
      onSelect: () => openEntry(e),
    },
    ...(!e.directory &&
    (isEditable(e) ||
      (isSqlite(e.name, e.mime) && perms.sqlite) ||
      ((imageType(e.name) || (isGzLog(e.name) && gunzipSupported())) &&
        perms.readContent &&
        e.size <= maxView))
      ? [
          {
            type: 'item' as const,
            label: 'Download',
            icon: 'download' as const,
            onSelect: () => void download([e]),
          },
        ]
      : []),
    ...(e.directory
      ? [
          {
            type: 'item' as const,
            label: 'Download as zip',
            icon: 'download' as const,
            onSelect: () => void download([e]),
          },
        ]
      : []),
    { type: 'sep' },
    {
      type: 'item',
      label: 'Rename',
      icon: 'edit',
      disabled: !perms.update,
      onSelect: () => void askRename(e),
    },
    {
      type: 'item',
      label: 'Move',
      icon: 'arrr',
      disabled: !perms.update,
      onSelect: () => void askMove([e.name]),
    },
    {
      type: 'item',
      label: 'Copy…',
      icon: 'copy',
      disabled: !perms.create || !writable,
      onSelect: () => void askCopy(e),
    },
    {
      type: 'item',
      label: 'Create link',
      icon: 'plug',
      disabled: !perms.create || !writable,
      onSelect: () => void askSymlink(e),
    },
    ...(targets.length && perms.readContent
      ? [
          {
            type: 'item' as const,
            label: 'Copy to server…',
            icon: 'store' as const,
            onSelect: () => void askCopyRemote([e.name]),
          },
        ]
      : []),
    ...(isArchive(e.name) && e.file
      ? [
          {
            type: 'item' as const,
            label: 'Extract here',
            icon: 'box' as const,
            disabled: !perms.archive,
            onSelect: () => decompress.mutate(e.name),
          },
          {
            type: 'item' as const,
            label: 'Extract to…',
            icon: 'folder' as const,
            disabled: !perms.archive,
            onSelect: () => void askExtractTo(e.name),
          },
        ]
      : [
          {
            type: 'item' as const,
            label: 'Compress…',
            icon: 'box' as const,
            disabled: !perms.archive,
            onSelect: () => void askCompress([e.name]),
          },
        ]),
    { type: 'sep' },
    {
      type: 'item',
      label: 'Delete',
      icon: 'trash',
      danger: true,
      disabled: !perms.del,
      onSelect: () => void askDelete([e.name]),
    },
  ];

  const toggle = (name: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });
  const allSelected = entries.length > 0 && entries.every((e) => selected.has(e.name));
  const selEntries = entries.filter((e) => selected.has(e.name));

  // Ctrl/⌘ + A / C / X / V and Delete on the selection (stock files.* shortcuts). Ignored while typing.
  const keys = useRef({ entries, selected, clipTo, paste, askDelete, perms });
  keys.current = { entries, selected, clipTo, paste, askDelete, perms };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(
          'input, textarea, select, [contenteditable="true"], .cm-editor, [role="dialog"], [role="menu"]',
        )
      )
        return;
      const k = keys.current;
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'a') {
        e.preventDefault();
        setSelected(new Set(k.entries.map((x) => x.name)));
      } else if (mod && key === 'c' && k.selected.size) {
        if (window.getSelection()?.toString()) return; // let normal text copy work
        e.preventDefault();
        k.clipTo('copy', [...k.selected]);
      } else if (mod && key === 'x' && k.selected.size && k.perms.update) {
        e.preventDefault();
        k.clipTo('cut', [...k.selected]);
      } else if (mod && key === 'v') {
        e.preventDefault();
        void k.paste();
      } else if (!mod && e.key === 'Delete' && k.selected.size && k.perms.del) {
        e.preventDefault();
        void k.askDelete([...k.selected]);
      } else if (!mod && e.key === 'Escape' && k.selected.size) setSelected(new Set());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sortBy = (key: 'name' | 'size' | 'modified') =>
    setSort((cur) => (cur === `${key}_asc` ? (`${key}_desc` as SortMode) : (`${key}_asc` as SortMode)));
  const sortMark = (key: string) => (sort === `${key}_asc` ? ' ↑' : sort === `${key}_desc` ? ' ↓' : '');

  const cols = '28px minmax(0,3fr) 110px 140px 40px';

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop zone wrapper; uploads are also available via the Upload button
    <div
      className={dragging ? 'files dz' : 'files'}
      onDragOver={(e) => {
        if (!perms.create || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        uploadFiles(e.dataTransfer.files);
      }}
    >
      {/* the path bar is the visible title; this keeps the panels' h3s in order for screen readers */}
      <h2 className="sr">Files</h2>
      <div className="hdr">
        <nav className="crumb grow" aria-label="Path">
          <button
            type="button"
            className={dropAt === '/' ? 'cr drop' : 'cr'}
            onClick={() => go('/')}
            {...dropProps('/')}
          >
            container
          </button>
          {segments(dir).map((s) => (
            <span key={s.path} style={{ display: 'contents' }}>
              <span aria-hidden>/</span>
              <button
                type="button"
                className={dropAt === s.path ? 'cr drop' : 'cr'}
                onClick={() => go(s.path)}
                aria-current={s.path === dir ? 'page' : undefined}
                {...dropProps(s.path)}
              >
                {s.name}
              </button>
            </span>
          ))}
        </nav>
        <button
          type="button"
          className="pbtn"
          aria-pressed={searching}
          onClick={() => setSearching(!searching)}
          title="Search this folder and below by name or content"
        >
          <Icon name="search" size={14} /> Search
        </button>
        <button
          type="button"
          className="pbtn"
          aria-pressed={space}
          onClick={() => setSpace(!space)}
          title="See which folders use the most disk space"
        >
          <Icon name="gauge" size={14} /> Space
        </button>
        <DiskMeter serverId={id} limitMib={server.limits?.disk ?? 0} />
        <Link className="pbtn" to={`/servers/${id}/trash`} title="Restore deleted files">
          <Icon name="trash" size={14} /> Trash
        </Link>
        <a
          className="pbtn deskonly"
          href={vscodeUrl(id)}
          title="Open this server's files in VS Code (needs the Calagopus extension for VS Code)"
        >
          <Icon name="edit" size={14} /> VS Code
        </a>
        <label className="spill" style={{ width: 200 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Filter files"
            placeholder="Filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        {perms.create ? (
          <>
            <button type="button" className="pbtn" onClick={() => void newFile()} disabled={!writable}>
              <Icon name="fileplus" size={14} /> New file
            </button>
            <button type="button" className="pbtn" onClick={() => void newFolder()} disabled={!writable}>
              <Icon name="folderplus" size={14} /> New folder
            </button>
            <button type="button" className="pbtn" onClick={() => void pullFromUrl()} disabled={!writable}>
              <Icon name="download" size={14} /> From URL
            </button>
            <button
              type="button"
              className="pbtn wh"
              onClick={() => fileInput.current?.click()}
              disabled={!writable}
            >
              <Icon name="upload" size={14} /> Upload
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                uploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </>
        ) : null}
      </div>

      {!writable ? (
        <div className="card ck2 wn">
          <Icon name="lock" />
          <span>This filesystem is read-only right now.</span>
        </div>
      ) : null}

      {myClip ? (
        <div className="card ck2" role="status" style={{ marginBottom: 8 }}>
          <Icon name={myClip.mode === 'cut' ? 'arrr' : 'copy'} />
          <span className="grow">
            {myClip.names.length} item{myClip.names.length > 1 ? 's' : ''}{' '}
            {myClip.mode === 'cut' ? 'cut' : 'copied'} from <span className="mono">{myClip.dir}</span>
          </span>
          <button
            type="button"
            className="pbtn wh"
            disabled={!!pasteBlocked}
            title={pasteBlocked ?? 'Paste here (Ctrl+V)'}
            onClick={() => void paste()}
          >
            Paste here
          </button>
          <button type="button" className="ib" aria-label="Clear clipboard" onClick={() => setClip(null)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ) : null}
      {selected.size > 0 ? (
        <div className="fbar" role="toolbar" aria-label="Selection actions">
          <b>{selected.size} selected</b>
          <span className="grow" />
          <button type="button" className="pbtn" onClick={() => void download(selEntries)}>
            <Icon name="download" size={14} /> Download
          </button>
          <button
            type="button"
            className="pbtn"
            disabled={!perms.update}
            onClick={() =>
              selected.size === 1 && selEntries[0]
                ? void askRename(selEntries[0])
                : setBulkRename(selEntries.map((x) => x.name))
            }
          >
            Rename{selected.size > 1 ? '…' : ''}
          </button>
          <button
            type="button"
            className="pbtn"
            disabled={!perms.update}
            onClick={() => void askMove([...selected])}
          >
            Move
          </button>
          <button
            type="button"
            className="pbtn"
            disabled={!perms.update}
            title="Cut (Ctrl+X), then paste in another folder"
            onClick={() => clipTo('cut', [...selected])}
          >
            Cut
          </button>
          <button
            type="button"
            className="pbtn"
            disabled={!perms.create}
            title="Copy (Ctrl+C), then paste in another folder"
            onClick={() => clipTo('copy', [...selected])}
          >
            Copy
          </button>
          <button
            type="button"
            className="pbtn"
            disabled={!perms.archive}
            onClick={() => void askCompress([...selected])}
          >
            Compress
          </button>
          {targets.length && perms.readContent ? (
            <button type="button" className="pbtn" onClick={() => void askCopyRemote([...selected])}>
              Copy to server
            </button>
          ) : null}
          <button
            type="button"
            className="pbtn dng"
            disabled={!perms.del}
            onClick={() => void askDelete([...selected])}
          >
            <Icon name="trash" size={14} /> Delete
          </button>
          <button
            type="button"
            className="ib"
            aria-label="Clear selection"
            onClick={() => setSelected(new Set())}
          >
            <Icon name="x" />
          </button>
        </div>
      ) : null}

      <IncompleteUploads
        serverId={id}
        directory={dir}
        // our own queued/running uploads are not "incomplete" (Wings can show them inactive between chunks)
        uploads={((q.data?.pages[0] as { uploads?: PartialUpload[] } | undefined)?.uploads ?? []).filter(
          (u) =>
            !uploadItems.some(
              (x) =>
                x.serverId === id &&
                x.directory === dir &&
                x.name === u.target_name &&
                (x.state === 'queued' || x.state === 'uploading'),
            ),
        )}
        canUpload={perms.create && writable}
        onResume={(f) => addUploads(id, dir, [f], () => void refresh())}
        onChanged={() => void refresh()}
      />
      <UploadPanel serverId={id} />
      <OperationsPanel serverId={id} canCancel={perms.update} />
      {details ? (
        <FileDetails
          key={`${dir}/${details}`}
          serverId={id}
          root={dir}
          name={details}
          canUpdate={perms.update}
          onClose={() => setDetails(null)}
        />
      ) : null}
      {bulkRename ? (
        <MassRename
          key={`${dir}:${bulkRename.join('/')}`}
          entries={entries.filter((x) => bulkRename.includes(x.name))}
          existing={allNames}
          busy={renameMany.isPending}
          onClose={() => setBulkRename(null)}
          onApply={async (pairs) => {
            // Not every page is loaded: ask the node whether any target name is already taken.
            if (q.hasNextPage) {
              const taken = await targetsTaken(pairs.map((x) => x.to));
              if (taken.length)
                return void toastError(
                  `Already exists: ${taken.slice(0, 5).join(', ')}${taken.length > 5 ? '…' : ''}`,
                );
            }
            renameMany.mutate(pairs, {
              onSuccess: () => {
                setBulkRename(null);
                setSelected(new Set());
              },
            });
          }}
        />
      ) : null}
      {space ? (
        <SpacePanel
          key={dir}
          serverId={id}
          dir={dir}
          onClose={() => setSpace(false)}
          onOpen={(p) => {
            const n = normalize(p);
            nav(`${base}${urlPath(n)}`);
          }}
        />
      ) : null}
      {searching ? (
        <FileSearch
          key={dir}
          serverId={id}
          dir={dir}
          canReadContent={perms.readContent}
          onClose={() => setSearching(false)}
          onOpen={(p, isDir, line) => {
            const n = normalize(p);
            setSearching(false);
            if (isDir) nav(`${base}${urlPath(n)}`);
            else {
              const d = parent(n);
              nav(`${base}${urlPath(d)}?edit=${encodeURIComponent(n)}${line ? `&line=${line}` : ''}`);
            }
          }}
        />
      ) : null}

      {q.isPending ? (
        <Loading label="Loading files">
          <div className="tbl">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} h={28} r={10} />
            ))}
          </div>
        </Loading>
      ) : q.error ? (
        <ErrorState
          error={q.error}
          onRetry={
            q.error instanceof ApiError && q.error.status === 404 && dir !== '/'
              ? () => go(parent(dir))
              : () => q.refetch()
          }
        />
      ) : (
        <section className="tbl ftbl" aria-label={`Files in ${dir}`}>
          <div className="tr h" style={{ gridTemplateColumns: cols }}>
            <button
              type="button"
              role="checkbox"
              aria-checked={allSelected}
              aria-label="Select all"
              className={allSelected ? 'cb on' : 'cb'}
              onClick={() => setSelected(allSelected ? new Set() : new Set(entries.map((e) => e.name)))}
            />
            {SORTS.map((s) => (
              <button key={s.key} type="button" className="th" onClick={() => sortBy(s.key)}>
                {s.label}
                {sortMark(s.key)}
              </button>
            ))}
            <span className="sr">Actions</span>
          </div>
          {dir !== '/' ? (
            <div
              className={dropAt === parent(dir) ? 'tr drop' : 'tr'}
              style={{ gridTemplateColumns: cols }}
              {...dropProps(parent(dir))}
            >
              <span />
              <button
                type="button"
                className="fn"
                onClick={() => go(parent(dir))}
                title="Up one folder (drop here to move up)"
              >
                <Icon name="back" /> ..
              </button>
              <span />
              <span />
              <span />
            </div>
          ) : null}
          {entries.length === 0 ? (
            <EmptyState>{filter ? 'No files match the filter.' : 'This folder is empty.'}</EmptyState>
          ) : (
            entries.map((e) => (
              // biome-ignore lint/a11y/noStaticElementInteractions: drag-to-move is a mouse shortcut; Move in the row menu and selection bar does the same
              <div
                key={e.name}
                className={`tr${selected.has(e.name) ? ' sel' : ''}${dropAt === join(dir, e.name) ? ' drop' : ''}`}
                style={{ gridTemplateColumns: cols }}
                draggable={canDrag}
                onDragStart={canDrag ? (ev) => dragStart(ev, e.name) : undefined}
                onDragEnd={() => setDropAt(null)}
                {...(e.directory ? dropProps(join(dir, e.name)) : {})}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected.has(e.name)}
                  aria-label={`Select ${e.name}`}
                  className={selected.has(e.name) ? 'cb on' : 'cb'}
                  onClick={() => toggle(e.name)}
                />
                {(() => {
                  const cls = `fn ${iconFor(e) === 'box' ? 'arc' : ''} ${e.directory ? 'dir' : ''} ${extension(e.name) === 'jar' ? 'jar' : ''}`;
                  const inner = (
                    <>
                      <Icon name={iconFor(e)} />
                      <span className="nm">{e.name}</span>
                      {e.symlink ? (
                        <span className="chip" style={{ fontSize: 11, padding: '0 8px' }}>
                          link
                        </span>
                      ) : null}
                      {drafts.has(e.name) ? (
                        <span
                          className="chip"
                          style={{ fontSize: 11, padding: '0 8px' }}
                          title="You have unsaved edits for this file in this browser; open it to restore or discard them"
                        >
                          Unsaved draft
                        </span>
                      ) : null}
                    </>
                  );
                  const href = hrefFor(e);
                  // Real links where opening navigates, so middle-click / Ctrl-click open a new tab.
                  return href ? (
                    <Link
                      className={cls}
                      to={href}
                      title={e.name}
                      draggable={false}
                      onClick={() => e.directory && setSelected(new Set())}
                    >
                      {inner}
                    </Link>
                  ) : (
                    <button type="button" className={cls} onClick={() => openEntry(e)} title={e.name}>
                      {inner}
                    </button>
                  );
                })()}
                <span className="mute">{e.directory ? '—' : bytes(e.size)}</span>
                <span className="mute" title={new Date(e.modified).toLocaleString()}>
                  {ago(e.modified)}
                </span>
                <Menu
                  label={`Actions for ${e.name}`}
                  placement="bottom-end"
                  entries={rowMenu(e)}
                  trigger={(p) => (
                    <button type="button" className="ib" aria-label={`Actions for ${e.name}`} {...p}>
                      <Icon name="dots" />
                    </button>
                  )}
                />
              </div>
            ))
          )}
          {q.hasNextPage ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
              <button
                type="button"
                className="pbtn ol"
                onClick={() => q.fetchNextPage()}
                disabled={q.isFetchingNextPage}
              >
                {q.isFetchingNextPage ? 'Loading…' : `Load more (${entries.length} of ${total})`}
              </button>
            </div>
          ) : null}
        </section>
      )}
      <p className="cap">
        {total} item{total === 1 ? '' : 's'}
        {perms.create ? ' · Drop files here to upload' : ''} ·{' '}
        <Link to={`/servers/${id}`} className="cap">
          Back to console
        </Link>
      </p>
    </div>
  );
}

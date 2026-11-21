// The Advanced file manager (design system FileManagerAdvanced): activity bar, explorer tree, editor tabs with unsaved
// dots, breadcrumb, an editor with line numbers, current-line highlight, find/replace widget and minimap, and a
// status bar. The editor is a transparent textarea over a highlighted copy of the text (@h0/core/highlight), so
// typing, selection, undo and IME stay native. Desktop only (README); phones keep Basic.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { badge, baseName, canEdit, type Entry, join, parent, sortEntries } from '@h0/core/files';
import { bytes } from '@h0/core/format';
import { canFormat, formatConfig, formatKind } from '@h0/core/formatConfig';
import {
  findAll,
  indentOf,
  LANG_LABEL,
  langOf,
  lineCol,
  lineStart,
  markHits,
  type Tok,
  tokenize,
  yamlPath,
} from '@h0/core/highlight';
import { can } from '@h0/core/permissions';
import { storage } from '@h0/core/storage';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  RichDialog,
  SearchPill,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { load as loadYaml } from 'js-yaml';
import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readText, writeText } from '@/features/server/queries';
import { useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { BackupsPanel, ServerPanel } from './AdvancedPanels';
import { HistoryDialog } from './History';
import { files, fk, useListing, useRefreshFiles } from './queries';

const LH = 20; // .etext .l height
const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|svg)$/i;
const draftKey = (id: string, path: string) => `h0:draft:${id}:${path}`;
const MAX_HIGHLIGHT_LINES = 20_000;

interface Doc {
  path: string;
  /** an image shown in the viewer (signed download URL) */
  image?: string;
  /** null while loading; undefined = read-only notice instead of the editor */
  text: string | null | undefined;
  saved: string;
  notice?: string;
  error?: string;
}

type Panel = 'explorer' | 'search' | 'unsaved' | 'backups' | 'server';
const PANEL_LABEL: Record<Panel, string> = {
  explorer: 'Explorer',
  search: 'Search in files',
  unsaved: 'Unsaved files',
  backups: 'Backups',
  server: 'Server',
};

const tokCache = new Map<string, Tok[]>();
function toks(line: string, lang: ReturnType<typeof langOf>): Tok[] {
  const k = `${lang}\u0000${line}`;
  let v = tokCache.get(k);
  if (!v) {
    v = tokenize(line, lang);
    if (tokCache.size > 50_000) tokCache.clear();
    tokCache.set(k, v);
  }
  return v;
}

export function Advanced({
  s,
  dir,
  home,
  go,
  onBackups,
  onNew,
  openFirst,
}: {
  s: ApiServer;
  dir: string;
  home: string;
  go: (p: string) => void;
  onBackups: () => void;
  onNew: (kind: 'file' | 'folder') => void;
  /** a file to open on arrival (the Basic selection, or "Edit" from Basic) */
  openFirst?: string;
}) {
  const id = s.uuid_short;
  const store = useServerStore();
  const conn = useConsole(store, (x) => x.conn);
  const power = useConsole(store, (x) => x.power);
  const refresh = useRefreshFiles(id);
  const qc = useQueryClient();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('explorer');
  const [closing, setClosing] = useState<string | null>(null);
  const [quick, setQuick] = useState(false);
  const [restart, setRestart] = useState(false);
  // files saved while the server ran: they apply after a restart (status bar and the Server panel)
  const [pending, setPending] = useState<string[]>([]);
  const needsRestart = pending.length > 0;
  useEffect(() => {
    if (power === 'offline') setPending([]);
  }, [power]);
  const [minimap, setMinimap] = useState(() => storage.get('h0:fm:minimap') !== '0');
  const [exOpen, setExOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const writable = can(s, 'files.create');
  const doc = docs.find((d) => d.path === active) ?? null;
  const dirty = docs.filter((d) => typeof d.text === 'string' && d.text !== d.saved);

  const open = useCallback(
    async (path: string, e?: Pick<Entry, 'size' | 'editable' | 'file' | 'directory' | 'mime'>) => {
      setActive(path);
      setExOpen(false);
      if (docs.some((d) => d.path === path)) return;
      // viewers: images open as a picture instead of the editor (README "viewers", M3)
      if (IMAGE.test(path) && can(s, 'files.read-content')) {
        setDocs((d) => [...d, { path, text: undefined, saved: '', notice: 'Loading the picture…' }]);
        try {
          const url = await files.downloadUrl(id, parent(path), [baseName(path)], false);
          setDocs((d) => d.map((x) => (x.path === path ? { ...x, image: url, notice: undefined } : x)));
        } catch {
          setDocs((d) =>
            d.map((x) => (x.path === path ? { ...x, notice: 'Couldn’t load the picture.' } : x)),
          );
        }
        return;
      }
      const ro =
        e && !canEdit(e as Entry)
          ? e.size > 4 * 1024 * 1024
            ? `This file is ${bytes(e.size)}, too big to edit here. Download it instead.`
            : 'This file isn’t text (an archive, jar or world file), so it opens read-only.'
          : !can(s, 'files.read-content')
            ? 'You can’t read file contents on this server.'
            : undefined;
      if (ro) {
        setDocs((d) => [...d, { path, text: undefined, saved: '', notice: ro }]);
        return;
      }
      setDocs((d) => [...d, { path, text: null, saved: '' }]);
      const t = await readText(id, path);
      setDocs((d) =>
        d.map((x) =>
          x.path === path
            ? t === null
              ? {
                  ...x,
                  text: undefined,
                  notice: 'Couldn’t open the file. It may have been moved, or it isn’t text.',
                }
              : (() => {
                  // drafts: unsaved edits survive a reload (this browser only)
                  const dr = storage.json<{ text: string; saved: string } | null>(draftKey(id, path), null);
                  if (dr && dr.text !== t) {
                    toast({
                      title: `Restored unsaved changes to ${baseName(path)}`,
                      description:
                        dr.saved !== t
                          ? 'The file changed on the server since; check before saving.'
                          : undefined,
                      tone: 'info',
                    });
                    return { ...x, text: dr.text, saved: t };
                  }
                  if (dr) storage.remove(draftKey(id, path));
                  return { ...x, text: t, saved: t };
                })()
            : x,
        ),
      );
    },
    [docs, id, s],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: open the hand-over file once
  useEffect(() => {
    if (openFirst) void open(openFirst);
  }, [openFirst]);

  const setText = (path: string, text: string) =>
    setDocs((d) =>
      d.map((x) => {
        if (x.path !== path) return x;
        if (text === x.saved) storage.remove(draftKey(id, path));
        else storage.setJson(draftKey(id, path), { text, saved: x.saved });
        return { ...x, text };
      }),
    );

  const save = async (path = active) => {
    const d = docs.find((x) => x.path === path);
    if (!d || typeof d.text !== 'string' || d.text === d.saved || !writable) return true;
    try {
      await writeText(id, d.path, d.text);
      const text = d.text;
      setDocs((all) => all.map((x) => (x.path === d.path ? { ...x, saved: text } : x)));
      storage.remove(draftKey(id, d.path));
      toast({ title: `Saved ${baseName(d.path)}`, tone: 'ok' });
      if (power === 'running' || power === 'starting')
        setPending((p) => (p.includes(d.path) ? p : [...p, d.path]));
      void qc.invalidateQueries({ queryKey: fk.list(id, parent(d.path)) });
      return true;
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'error' });
      return false;
    }
  };
  const close = (path: string, force = false) => {
    const d = docs.find((x) => x.path === path);
    if (!force && d && typeof d.text === 'string' && d.text !== d.saved) return setClosing(path);
    storage.remove(draftKey(id, path));
    setDocs((all) => {
      const left = all.filter((x) => x.path !== path);
      if (active === path) setActive(left[left.length - 1]?.path ?? null);
      return left;
    });
  };

  // Format (@h0/core/formatConfig): conservative, keeps comments; YAML is checked with js-yaml afterwards
  const formattable = !!doc && typeof doc.text === 'string' && canFormat(doc.path) && writable;
  const format = () => {
    if (!doc || typeof doc.text !== 'string' || !formattable) return;
    const before = doc.text;
    const path = doc.path;
    const r = formatConfig(path, before);
    if (!r.ok) return toast({ title: 'Couldn’t format', description: r.error, tone: 'error' });
    let warn: string | undefined;
    if (formatKind(path) === 'yaml') {
      try {
        loadYaml(r.text);
      } catch (e) {
        const line = (e as { mark?: { line?: number } }).mark?.line;
        warn = `The YAML has a mistake${typeof line === 'number' ? ` on line ${line + 1}` : ''}; only spaces were changed.`;
      }
    }
    if (!r.changed)
      return toast({ title: `${baseName(path)} is already tidy`, description: warn, tone: 'info' });
    setText(path, r.text);
    toast({
      title: `Formatted ${baseName(path)}`,
      description: warn ?? 'Not saved yet: check it, then press Ctrl S.',
      tone: warn ? 'info' : 'ok',
      action: { label: 'Undo', onClick: () => setText(path, before) },
    });
  };

  // Ctrl+P quick open, Ctrl+S anywhere in the Advanced view, Shift+Alt+F formats (as in VS Code)
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if (e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyF') {
        e.preventDefault();
        format();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'p') {
        e.preventDefault();
        setQuick(true);
      } else if (key === 's') {
        e.preventDefault();
        void save();
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });

  const rel = (p: string) =>
    home !== '/' && p.startsWith(`${home}/`) ? p.slice(home.length + 1) : p.slice(1);

  return (
    <div className={exOpen ? 'ide h0-ide ex-open' : 'ide h0-ide'}>
      <nav className="ide-ab" aria-label="Side panel">
        <AbButton
          on={panel === 'explorer'}
          label="Explorer"
          icon="folder"
          onClick={() => {
            setPanel('explorer');
            setExOpen((o) => panel !== 'explorer' || !o);
          }}
        />
        {can(s, 'files.read-content') ? (
          <AbButton
            on={panel === 'search'}
            label="Search in files"
            icon="search"
            onClick={() => {
              setPanel('search');
              setExOpen(true);
            }}
          />
        ) : null}
        {can(s, 'backups.read') ? (
          <AbButton
            on={panel === 'backups'}
            label="Backups"
            icon="shield"
            onClick={() => {
              setPanel('backups');
              setExOpen(true);
            }}
          />
        ) : null}
        <AbButton
          on={panel === 'server'}
          label="Server"
          icon="gauge"
          badge={pending.length || undefined}
          onClick={() => {
            setPanel('server');
            setExOpen(true);
          }}
        />
        <AbButton
          on={panel === 'unsaved'}
          label="Unsaved files"
          icon="edit"
          badge={dirty.length || undefined}
          onClick={() => {
            setPanel('unsaved');
            setExOpen(true);
          }}
        />
        <span className="grow" />
        <Menu
          side="right"
          align="end"
          trigger={
            <button type="button" className="b" aria-label="Editor settings">
              <Icon name="gear" size={16} />
            </button>
          }
          items={[
            {
              kind: 'check',
              label: 'Show minimap',
              checked: minimap,
              onCheckedChange: (v) => {
                setMinimap(v);
                storage.set('h0:fm:minimap', v ? '1' : '0');
              },
            },
            { label: 'Quick open…', icon: 'search', shortcut: ['Ctrl', 'P'], onSelect: () => setQuick(true) },
            {
              label: 'Format document',
              icon: 'edit',
              shortcut: ['Shift', 'Alt', 'F'],
              disabled: !formattable,
              onSelect: format,
            },
          ]}
        />
      </nav>

      <aside className="ide-ex" aria-label={PANEL_LABEL[panel]}>
        {panel === 'backups' ? (
          <BackupsPanel s={s} onOpenTab={onBackups} />
        ) : panel === 'server' ? (
          <ServerPanel s={s} pending={pending.map(rel)} onRestart={() => setRestart(true)} />
        ) : panel === 'explorer' ? (
          <Explorer
            s={s}
            home={home}
            dir={dir}
            active={active}
            dirty={dirty.map((d) => d.path)}
            onOpen={open}
            onNew={onNew}
            refresh={refresh}
          />
        ) : panel === 'search' ? (
          <SearchPanel s={s} home={home} onOpen={(p) => void open(p)} />
        ) : (
          <>
            <div className="xh">
              <span>Unsaved files</span>
              {dirty.length && writable ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void Promise.all(dirty.map((d) => save(d.path)))}
                >
                  Save all
                </Button>
              ) : null}
            </div>
            <ul className="tree" aria-label="Unsaved files">
              {dirty.length ? (
                dirty.map((d) => (
                  <li key={d.path}>
                    <button
                      type="button"
                      className={d.path === active ? 'tn leaf on' : 'tn leaf'}
                      onClick={() => setActive(d.path)}
                    >
                      <FileBadge name={d.path} />
                      <span className="nm">{rel(d.path)}</span>
                      <span className="gs">M</span>
                    </button>
                  </li>
                ))
              ) : (
                <li className="h0-ide-empty mute">Everything is saved.</li>
              )}
            </ul>
          </>
        )}
      </aside>

      <section className="ide-ed" aria-label="Editor">
        {docs.length ? (
          <div className="etabs" role="toolbar" aria-label="Open files">
            {docs.map((d) => {
              const isDirty = typeof d.text === 'string' && d.text !== d.saved;
              return (
                <div
                  key={d.path}
                  className={d.path === active ? 'etab on' : 'etab'}
                  title={d.path}
                  onAuxClick={(e) => {
                    if (e.button === 1) close(d.path);
                  }}
                >
                  <button
                    type="button"
                    className="h0-etabbtn"
                    aria-current={d.path === active ? 'true' : undefined}
                    onClick={() => setActive(d.path)}
                  >
                    <FileBadge name={d.path} />
                    {baseName(d.path)}
                  </button>
                  <button
                    type="button"
                    className={isDirty ? 'x h0-dx' : 'x'}
                    aria-label={isDirty ? `Close ${baseName(d.path)} (unsaved)` : `Close ${baseName(d.path)}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      close(d.path);
                    }}
                  >
                    {isDirty ? <span className="dirty" aria-hidden="true" /> : null}
                    <Icon name="x" size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
        {doc ? (
          <Editor
            key={doc.path}
            doc={doc}
            home={home}
            go={go}
            minimap={minimap}
            readOnly={!writable}
            onChange={(t) => setText(doc.path, t)}
          />
        ) : (
          <div className="h0-ide-blank">
            <EmptyState icon="file" title="No file open" small>
              Pick a file in the explorer, or press Ctrl P to open one by name.
            </EmptyState>
          </div>
        )}
      </section>

      <footer className="ide-sb">
        <span className={conn === 'live' ? 'ok2' : undefined}>
          {conn === 'live' ? 'Connected' : conn === 'reconnecting' ? 'Reconnecting…' : 'Offline'}
        </span>
        <span>{dirty.length ? `${dirty.length} unsaved` : 'All saved'}</span>
        <span className="grow" />
        <StatusInfo doc={doc} />
        {formattable ? (
          <button type="button" className="h0-sbbtn" onClick={format} title="Format (Shift Alt F)">
            Format
          </button>
        ) : null}
        {doc && typeof doc.text === 'string' && can(s, 'files.read-content') ? (
          <button type="button" className="h0-sbbtn" onClick={() => setHistory(true)}>
            History
          </button>
        ) : null}
        {needsRestart && can(s, 'control.restart') ? (
          <button type="button" className="h0-sbbtn" onClick={() => setRestart(true)}>
            Restart to apply
          </button>
        ) : null}
      </footer>

      {doc ? (
        <HistoryDialog
          id={id}
          file={doc.path}
          open={history}
          onClose={() => setHistory(false)}
          onUse={(t) => setText(doc.path, t)}
          current={typeof doc.text === 'string' ? doc.text : undefined}
        />
      ) : null}
      <RichDialog
        open={closing !== null}
        onOpenChange={(o) => !o && setClosing(null)}
        title={`Save changes to ${closing ? baseName(closing) : ''}?`}
        description="Your changes are lost if you don’t save them."
        icon="edit"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setClosing(null)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (closing) close(closing, true);
                setClosing(null);
              }}
            >
              Don’t save
            </Button>
            {writable ? (
              <Button
                variant="primary"
                onClick={async () => {
                  if (closing && (await save(closing))) close(closing, true);
                  setClosing(null);
                }}
              >
                Save
              </Button>
            ) : null}
          </>
        }
      />
      <ConfirmDialog
        open={restart}
        onOpenChange={setRestart}
        title={`Restart ${s.name}?`}
        description="Players are disconnected for a moment while the server restarts and loads your changes."
        icon="refresh"
        tone="warn"
        confirmLabel="Restart"
        onConfirm={async () => {
          setRestart(false);
          try {
            await unwrap(
              api.POST('/api/client/servers/{server}/power', {
                params: { path: { server: id } },
                body: { action: 'restart' } as never,
              }),
            );
            setPending([]);
            toast({ title: 'Restarting', tone: 'working' });
          } catch (e) {
            toast({ title: 'Couldn’t restart', description: (e as Error).message, tone: 'error' });
          }
        }}
      />
      <QuickOpen
        s={s}
        home={home}
        open={quick}
        onClose={() => setQuick(false)}
        onPick={(p, e) => void open(p, e)}
      />
    </div>
  );
}

function AbButton({
  on,
  label,
  icon,
  badge: n,
  onClick,
}: {
  on?: boolean;
  label: string;
  icon: 'folder' | 'search' | 'shield' | 'edit' | 'gauge';
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={on ? 'b on' : 'b'}
      aria-label={n ? `${label}, ${n}` : label}
      aria-pressed={on}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
      {n ? <span className="badge">{n}</span> : null}
    </button>
  );
}

function FileBadge({ name }: { name: string }) {
  const b = badge({ name: baseName(name), directory: false });
  const json = /\.json5?$/i.test(name);
  return (
    <span className={`ft ${b?.cls ?? ''}`} aria-hidden="true">
      {json ? '{}' : /\.jar$/i.test(name) ? 'J' : /\.dat$/i.test(name) ? 'D' : b?.letter}
    </span>
  );
}

/* ---------------- explorer ---------------- */

function Explorer({
  s,
  home,
  dir,
  active,
  dirty,
  onOpen,
  onNew,
  refresh,
}: {
  s: ApiServer;
  home: string;
  dir: string;
  active: string | null;
  dirty: string[];
  onOpen: (p: string, e: Entry) => void;
  onNew: (kind: 'file' | 'folder') => void;
  refresh: () => unknown;
}) {
  // the folders on the way to the current folder start open
  const [openDirs, setOpenDirs] = useState<Set<string>>(() => {
    const set = new Set<string>();
    for (let p = dir; p !== '/' && p.startsWith(home); p = parent(p)) set.add(p);
    return set;
  });
  const [rootOpen, setRootOpen] = useState(true);
  const toggle = (p: string, on: boolean) =>
    setOpenDirs((o) => {
      const n = new Set(o);
      if (on) n.add(p);
      else n.delete(p);
      return n;
    });
  return (
    <>
      <div className="xh">
        <span>Explorer</span>
        {can(s, 'files.create') ? (
          <>
            <IconButton icon="fileplus" label="New file" onClick={() => onNew('file')} />
            <IconButton icon="folderplus" label="New folder" onClick={() => onNew('folder')} />
          </>
        ) : null}
        <IconButton icon="refresh" label="Refresh" onClick={() => void refresh()} />
      </div>
      <button
        type="button"
        className="sect h0-sect"
        aria-expanded={rootOpen}
        onClick={() => setRootOpen((o) => !o)}
      >
        <span
          className="chev"
          style={{
            transform: rootOpen ? 'rotate(90deg)' : undefined,
            display: 'inline-flex',
            color: 'var(--mute)',
          }}
        >
          <Icon name="chevr" size={12} />
        </span>
        {s.name.toUpperCase()}
      </button>
      {rootOpen ? (
        <ul className="tree" aria-label="Files" style={{ padding: 0 }}>
          <TreeLevel
            s={s}
            path={home}
            openDirs={openDirs}
            toggle={toggle}
            active={active}
            dirty={dirty}
            onOpen={onOpen}
          />
        </ul>
      ) : null}
    </>
  );
}

function TreeLevel({
  s,
  path,
  openDirs,
  toggle,
  active,
  dirty,
  onOpen,
}: {
  s: ApiServer;
  path: string;
  openDirs: Set<string>;
  toggle: (p: string, on: boolean) => void;
  active: string | null;
  dirty: string[];
  onOpen: (p: string, e: Entry) => void;
}) {
  const list = useListing(s.uuid_short, path, can(s, 'files.read'));
  if (list.isPending)
    return (
      <li className="h0-ide-empty">
        <Skeleton w="70%" h={12} />
      </li>
    );
  if (list.isError) return <li className="h0-ide-empty mute">Couldn’t open this folder.</li>;
  const entries = sortEntries(list.data.entries);
  if (!entries.length) return <li className="h0-ide-empty mute">Empty</li>;
  return (
    <>
      {entries.map((e) => {
        const p = join(path, e.name);
        if (e.directory) {
          const isOpen = openDirs.has(p);
          return (
            <li key={e.name}>
              <button type="button" className="tn" aria-expanded={isOpen} onClick={() => toggle(p, !isOpen)}>
                <span className="chev" style={isOpen ? { transform: 'rotate(90deg)' } : undefined}>
                  <Icon name="chevr" size={12} />
                </span>
                <span className="fo">
                  <Icon name="folder" size={14} />
                </span>
                <span className="nm">{e.name}</span>
              </button>
              {isOpen ? (
                <ul>
                  <TreeLevel
                    s={s}
                    path={p}
                    openDirs={openDirs}
                    toggle={toggle}
                    active={active}
                    dirty={dirty}
                    onOpen={onOpen}
                  />
                </ul>
              ) : null}
            </li>
          );
        }
        return (
          <li key={e.name}>
            <button
              type="button"
              className={p === active ? 'tn leaf on' : 'tn leaf'}
              onClick={() => onOpen(p, e)}
            >
              <FileBadge name={e.name} />
              <span className="nm">{e.name}</span>
              {dirty.includes(p) ? <span className="gs">M</span> : null}
            </button>
          </li>
        );
      })}
    </>
  );
}

/* ---------------- search in files ---------------- */

function SearchPanel({ s, home, onOpen }: { s: ApiServer; home: string; onOpen: (p: string) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<string[] | null>(null);
  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const r = await unwrap(
        api.POST('/api/client/servers/{server}/files/search', {
          params: { path: { server: s.uuid_short } },
          body: {
            root: home,
            path_filter: null,
            size_filter: null,
            content_filter: {
              query: q,
              max_search_size: 5 * 1024 * 1024,
              include_unmatched: false,
              case_insensitive: true,
            },
            match_context: null,
          } as never,
        }),
      );
      setRes(r.entries.filter((e) => !e.directory).map((e) => join(home, e.name)));
    } catch (e) {
      toast({ title: 'Search didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="xh">
        <span>Search in files</span>
      </div>
      <form
        className="h0-ide-search"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <SearchPill
          label="Text to find"
          placeholder="Text to find"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </form>
      <ul className="tree" aria-label="Results" aria-busy={busy}>
        {busy ? (
          <li className="h0-ide-empty">
            <Skeleton w="80%" h={12} />
          </li>
        ) : res === null ? (
          <li className="h0-ide-empty mute">Finds text inside files up to 5 MiB. Press Enter to search.</li>
        ) : res.length === 0 ? (
          <li className="h0-ide-empty mute">No files contain “{q}”.</li>
        ) : (
          res.map((p) => (
            <li key={p}>
              <button type="button" className="tn leaf" title={p} onClick={() => onOpen(p)}>
                <FileBadge name={p} />
                <span className="nm">{p.slice(1)}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </>
  );
}

/* ---------------- quick open (Ctrl+P) ---------------- */

function QuickOpen({
  s,
  home,
  open,
  onClose,
  onPick,
}: {
  s: ApiServer;
  home: string;
  open: boolean;
  onClose: () => void;
  onPick: (p: string, e?: Entry) => void;
}) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Entry[]>([]);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (!open) return;
    setQ('');
    setRes([]);
  }, [open]);
  useEffect(() => {
    if (!open || q.trim().length < 2) return setRes([]);
    const t = setTimeout(async () => {
      try {
        const r = await unwrap(
          api.POST('/api/client/servers/{server}/files/search', {
            params: { path: { server: s.uuid_short } },
            body: {
              root: home,
              path_filter: { include: [`**/*${q.trim()}*`], exclude: [], case_insensitive: true },
              size_filter: null,
              content_filter: null,
              match_context: null,
            } as never,
          }),
        );
        setRes(r.entries.filter((e) => !e.directory).slice(0, 30) as Entry[]);
        setSel(0);
      } catch {
        setRes([]);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [q, open, s.uuid_short, home]);
  const pick = (e: Entry | undefined) => {
    if (!e) return;
    onPick(join(home, e.name), e);
    onClose();
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Open a file by name"
      icon="search"
      size="md"
    >
      <SearchPill
        label="File name"
        placeholder="File name, for example config.yml"
        value={q}
        autoFocus
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setSel((x) => Math.min(res.length - 1, x + 1));
          else if (e.key === 'ArrowUp') setSel((x) => Math.max(0, x - 1));
          else if (e.key === 'Enter') pick(res[sel]);
          else return;
          e.preventDefault();
        }}
      />
      <ul className="tree h0-quick" aria-label="Matching files">
        {res.map((e, i) => (
          <li key={e.name}>
            <button type="button" className={i === sel ? 'tn leaf on' : 'tn leaf'} onClick={() => pick(e)}>
              <FileBadge name={e.name} />
              <span className="nm">{e.name}</span>
            </button>
          </li>
        ))}
        {q.trim().length >= 2 && !res.length ? <li className="h0-ide-empty mute">No files match.</li> : null}
      </ul>
    </RichDialog>
  );
}

/* ---------------- editor ---------------- */

function StatusInfo({ doc }: { doc: Doc | null }) {
  const [pos, setPos] = useState({ line: 1, col: 1 });
  useEffect(() => {
    const f = (e: Event) => setPos((e as CustomEvent<{ line: number; col: number }>).detail);
    addEventListener('h0-caret', f);
    return () => removeEventListener('h0-caret', f);
  }, []);
  if (!doc || typeof doc.text !== 'string') return null;
  return (
    <>
      <span>
        Ln {pos.line}, Col {pos.col}
      </span>
      <span>{indentOf(doc.text)}</span>
      <span>UTF-8</span>
      <span>{doc.text.includes('\r\n') ? 'CRLF' : 'LF'}</span>
      <span>{LANG_LABEL[langOf(doc.path)]}</span>
    </>
  );
}

function Editor({
  doc,
  home,
  go,
  minimap,
  readOnly,
  onChange,
}: {
  doc: Doc;
  home: string;
  go: (p: string) => void;
  minimap: boolean;
  readOnly: boolean;
  onChange: (t: string) => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState(0);
  const [find, setFind] = useState<null | 'find' | 'replace'>(null);
  const [q, setQ] = useState('');
  const [rep, setRep] = useState('');
  const [hit, setHit] = useState(0);
  const [gotoOpen, setGotoOpen] = useState(false);
  const text = typeof doc.text === 'string' ? doc.text : '';
  const lang = langOf(doc.path);
  const lines = useMemo(() => text.split('\n'), [text]);
  const hits = useMemo(() => (find ? findAll(text, q) : []), [find, text, q]);
  const { line: curLine, col } = lineCol(text, caret);

  useEffect(() => {
    dispatchEvent(new CustomEvent('h0-caret', { detail: { line: curLine, col } }));
  }, [curLine, col]);

  const select = (a: number, b: number) => {
    const el = ta.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(a, b);
    setCaret(a);
    const ln = lineCol(text, a).line;
    const sc = scroller.current;
    if (sc && (ln * LH < sc.scrollTop + LH || ln * LH > sc.scrollTop + sc.clientHeight - LH))
      sc.scrollTop = Math.max(0, ln * LH - sc.clientHeight / 2);
  };
  const jump = (dir: 1 | -1) => {
    if (!hits.length) return;
    const i = (hit + dir + hits.length) % hits.length;
    setHit(i);
    const h = hits[i];
    if (h) select(h[0], h[1]);
  };
  const replaceOne = () => {
    const h = hits[hit];
    if (!h || readOnly) return;
    onChange(text.slice(0, h[0]) + rep + text.slice(h[1]));
  };
  const replaceAll = () => {
    if (!hits.length || readOnly) return;
    let out = '';
    let last = 0;
    for (const [a, b] of hits) {
      out += text.slice(last, a) + rep;
      last = b;
    }
    onChange(out + text.slice(last));
    toast({ title: `Replaced ${hits.length}`, tone: 'ok' });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'f') {
      e.preventDefault();
      const selText = text.slice(e.currentTarget.selectionStart, e.currentTarget.selectionEnd);
      if (selText && !selText.includes('\n')) setQ(selText);
      setFind((f) => (f === 'replace' ? 'replace' : 'find'));
    } else if (mod && key === 'h') {
      e.preventDefault();
      setFind('replace');
    } else if (mod && key === 'g') {
      e.preventDefault();
      setGotoOpen(true);
    } else if (e.key === 'Escape' && find) {
      setFind(null);
    } else if (e.key === 'Tab' && !readOnly && !mod) {
      // indent with the file's own unit instead of leaving the editor
      e.preventDefault();
      const unit =
        indentOf(text) === 'Tab' ? '\t' : ' '.repeat(Number(indentOf(text).replace(/\D/g, '')) || 2);
      const el = e.currentTarget;
      const a = el.selectionStart;
      const b = el.selectionEnd;
      onChange(text.slice(0, a) + unit + text.slice(b));
      requestAnimationFrame(() => el.setSelectionRange(a + unit.length, a + unit.length));
    }
  };

  if (doc.text === null)
    return (
      <div className="h0-ide-blank">
        <Skeleton w="60%" h={14} />
      </div>
    );
  if (doc.image)
    return (
      <div className="h0-ide-blank h0-viewer">
        <img src={doc.image} alt={baseName(doc.path)} />
      </div>
    );
  if (doc.text === undefined)
    return (
      <div className="h0-ide-blank">
        <EmptyState icon="lock" title="Read-only" small>
          {doc.notice}
        </EmptyState>
      </div>
    );

  const relDir = parent(doc.path);
  const segs = (home !== '/' && relDir.startsWith(home) ? relDir.slice(home.length) : relDir)
    .split('/')
    .filter(Boolean);
  const keyPath = lang === 'yaml' ? yamlPath(text, curLine) : [];
  // hits per line, as offsets within the line
  const lineHits = new Map<number, [number, number][]>();
  if (hits.length) {
    let off = 0;
    let li = 0;
    const starts = lines.map((l) => {
      const st = off;
      off += l.length + 1;
      return st;
    });
    for (const [a, b] of hits) {
      while (li < starts.length - 1 && (starts[li + 1] ?? 0) <= a) li++;
      const st = starts[li] ?? 0;
      const arr = lineHits.get(li) ?? [];
      arr.push([a - st, b - st]);
      lineHits.set(li, arr);
    }
  }
  const plain = lines.length > MAX_HIGHLIGHT_LINES;
  const crumb: ReactNode[] = [];
  segs.forEach((sg, i) => {
    const target = join(home !== '/' && relDir.startsWith(home) ? home : '/', ...segs.slice(0, i + 1));
    crumb.push(
      <button key={`d${target}`} type="button" className="h0-crumbbtn" onClick={() => go(target)}>
        {sg}
      </button>,
      <Icon key={`c${target}`} name="chevr" size={12} />,
    );
  });

  return (
    <>
      <div className="ecrumb">
        {crumb}
        <span style={{ color: 'var(--text)' }}>{baseName(doc.path)}</span>
        {keyPath.map((k, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a key path can repeat names
          <span key={i} className="h0-kp">
            <Icon name="chevr" size={12} />
            {k}
          </span>
        ))}
      </div>
      <div className="ecode">
        <div className="h0-escroll" ref={scroller}>
          <div className="egut" aria-hidden="true">
            {lines.map((_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: line numbers
              <div key={i} className={i + 1 === curLine ? 'cur' : undefined}>
                {i + 1}
              </div>
            ))}
          </div>
          <div className="etext">
            <div aria-hidden="true">
              {lines.map((l, i) => {
                const t = plain ? [{ t: l }] : toks(l, lang);
                const marked = lineHits.has(i) ? markHits(t, lineHits.get(i) ?? []) : t;
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity
                  <div key={i} className={i + 1 === curLine ? 'l cur' : 'l'}>
                    {marked.length
                      ? marked.map((x, j) => {
                          const inner = x.c ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: tokens of one line
                            <span key={j} className={x.c}>
                              {x.t}
                            </span>
                          ) : (
                            x.t
                          );
                          return 'hit' in x && x.hit ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: tokens of one line
                            <span key={`h${j}`} className="hit">
                              {inner}
                            </span>
                          ) : (
                            inner
                          );
                        })
                      : ' '}
                  </div>
                );
              })}
            </div>
            <textarea
              ref={ta}
              className="h0-eta"
              aria-label={baseName(doc.path)}
              aria-multiline="true"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              wrap="off"
              readOnly={readOnly}
              value={text}
              onChange={(e) => {
                onChange(e.target.value);
                setCaret(e.target.selectionStart);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={onKey}
            />
          </div>
        </div>
        {minimap ? (
          <div className="emini" aria-hidden="true">
            {lines.slice(0, 140).map((l, i) => (
              <i
                // biome-ignore lint/suspicious/noArrayIndexKey: one bar per line
                key={i}
                style={{
                  width: Math.max(4, Math.min(48, l.trimEnd().length * 1.4)),
                  marginInlineStart: Math.min(16, (l.length - l.trimStart().length) * 1.4),
                }}
              />
            ))}
          </div>
        ) : null}
        {find ? (
          <div className="efind" role="search">
            <input
              aria-label="Find"
              value={q}
              autoFocus
              onChange={(e) => {
                setQ(e.target.value);
                setHit(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jump(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  setFind(null);
                  ta.current?.focus();
                }
              }}
            />
            {find === 'replace' ? (
              <input
                aria-label="Replace with"
                placeholder="Replace"
                value={rep}
                onChange={(e) => setRep(e.target.value)}
              />
            ) : null}
            <span className="cap" style={{ padding: '0 4px' }}>
              {q ? (hits.length ? `${Math.min(hit + 1, hits.length)} of ${hits.length}` : 'No results') : ''}
            </span>
            <IconButton icon="up" label="Previous match" onClick={() => jump(-1)} disabled={!hits.length} />
            <IconButton icon="chev" label="Next match" onClick={() => jump(1)} disabled={!hits.length} />
            {find === 'replace' && !readOnly ? (
              <>
                <Button size="sm" variant="ghost" onClick={replaceOne} disabled={!hits.length}>
                  Replace
                </Button>
                <Button size="sm" variant="ghost" onClick={replaceAll} disabled={!hits.length}>
                  All
                </Button>
              </>
            ) : null}
            <IconButton
              icon="x"
              label="Close find"
              onClick={() => {
                setFind(null);
                ta.current?.focus();
              }}
            />
          </div>
        ) : null}
        {gotoOpen ? (
          <form
            className="efind"
            role="search"
            aria-label="Go to line"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(new FormData(e.currentTarget).get('line'));
              setGotoOpen(false);
              if (n > 0) {
                const a = lineStart(text, Math.min(n, lines.length));
                select(a, a);
              }
            }}
          >
            <input
              name="line"
              aria-label={`Go to line (1–${lines.length})`}
              placeholder={`Line 1–${lines.length}`}
              inputMode="numeric"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setGotoOpen(false);
                  ta.current?.focus();
                }
              }}
            />
            <IconButton icon="x" label="Close" type="button" onClick={() => setGotoOpen(false)} />
          </form>
        ) : null}
      </div>
    </>
  );
}

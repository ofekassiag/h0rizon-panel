import { defaultKeymap, history, historyKeymap, indentWithTab, toggleComment } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import {
  bracketMatching,
  foldGutter,
  HighlightStyle,
  indentOnInput,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { ConfigSuggestions } from '@/features/market/ConfigSuggestions';
import { ApiError } from '@/lib/api/client';
import { basename, extension, parent } from '@/lib/paths';
import { vscodeUrl } from '@/lib/vscode';
import { toast, toastError } from '@/stores/toast';
import { fileApi, rawContentKey } from './api';
import { type Draft, hashText, purgeDrafts, readDraft, removeDraft, writeDraft } from './drafts';
import { FileHistory } from './FileHistory';

/** DS editor theme: --syn-* tokens, card surface, mono 12.5/20 (16/24 on mobile via CSS). */
const theme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--card)',
    color: 'var(--text)',
    fontSize: 'var(--ed-fs, 12.5px)',
    height: '100%',
  },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: 'var(--ed-lh, 20px)' },
  '.cm-content': { caretColor: 'var(--text)', padding: '10px 0' },
  '.cm-gutters': { backgroundColor: 'var(--card)', color: 'var(--mute)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--w1)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 35%, transparent) !important',
  },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--warn) 25%, transparent)' },
  '.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--warn) 60%, transparent)' },
  '.cm-panels': {
    backgroundColor: 'var(--surf)',
    color: 'var(--text)',
    borderBottom: '1px solid var(--line)',
  },
  '.cm-panel input, .cm-panel button': { fontFamily: 'var(--font-sans)', fontSize: '13px' },
  '.cm-textfield': {
    background: 'var(--input)',
    border: '0',
    borderRadius: '8px',
    color: 'var(--text)',
    padding: '2px 8px',
  },
  '.cm-button': {
    background: 'var(--w2)',
    backgroundImage: 'none',
    border: '0',
    borderRadius: '8px',
    color: 'var(--text)',
  },
});

const highlight = HighlightStyle.define([
  {
    tag: [t.keyword, t.propertyName, t.attributeName, t.definition(t.propertyName)],
    color: 'var(--syn-key)',
  },
  { tag: [t.string, t.special(t.string)], color: 'var(--syn-str)' },
  { tag: [t.number, t.integer, t.float], color: 'var(--syn-num)' },
  { tag: [t.bool, t.null, t.atom], color: 'var(--syn-bool)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--syn-cm)', fontStyle: 'italic' },
  { tag: [t.heading, t.meta], color: 'var(--syn-key)', fontWeight: '600' },
]);

function language(name: string): { ext: Extension; label: string } {
  const e = extension(name);
  if (e === 'json' || e === 'mcmeta') return { ext: json(), label: 'JSON' };
  if (e === 'yml' || e === 'yaml') return { ext: StreamLanguage.define(yaml), label: 'YAML' };
  if (e === 'toml') return { ext: StreamLanguage.define(toml), label: 'TOML' };
  if (e === 'properties' || e === 'cfg' || e === 'conf' || e === 'ini' || e === 'env' || e === 'lang')
    return { ext: StreamLanguage.define(properties), label: 'Properties' };
  if (e === 'sh') return { ext: StreamLanguage.define(shell), label: 'Shell' };
  return { ext: [], label: 'Plain text' };
}

const DRAFT_DEBOUNCE_MS = 600;
const MAX_EDIT_BYTES = 5 * 1024 * 1024;

export default function FileEditor({
  serverId,
  path,
  canWrite,
  line,
}: {
  serverId: string;
  path: string;
  canWrite: boolean;
  /** 1-based line to jump to once the file is open (e.g. from a content search hit). */
  line?: number;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const jumpTo = useRef(line);
  const saved = useRef('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [pos, setPos] = useState({ line: 1, col: 1, lines: 1 });
  /** A stored draft that differs from the file as loaded (offered for restore). */
  const [draft, setDraft] = useState<(Draft & { stale: boolean }) | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Skip the unmount/rebuild draft flush (after Discard, a save or a History restore). */
  const skipFlush = useRef(false);
  /** Text typed while a save was in flight: carried into the rebuilt editor instead of being lost. */
  const carry = useRef<string | null>(null);
  const cancelDraftTimer = useCallback(() => {
    clearTimeout(draftTimer.current);
    draftTimer.current = undefined;
  }, []);
  const base = useRef('');
  // Memoised: a fresh Extension object each render would re-run the editor effect, destroying and
  // rebuilding the editor in a render loop that froze the page (2026-11-09).
  const lang = useMemo(() => language(basename(path)), [path]);
  const readOnly = useRef(new Compartment());

  const content = useQuery({
    queryKey: rawContentKey(serverId, path),
    queryFn: () => fileApi.read(serverId, path),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });

  const refetch = () => void content.refetch();

  const save = useCallback(async () => {
    const v = view.current;
    if (!v || !canWrite) return;
    const text = v.state.doc.toString();
    setSaving(true);
    try {
      // Someone (the server, a plugin, another tab) may have changed the file since we loaded or saved it.
      const disk = await fileApi.read(serverId, path).catch(() => null);
      if (typeof disk === 'string' && disk !== saved.current && disk !== text) {
        const ok = await confirmDialog({
          title: 'Changed on the server',
          message: `${basename(path)} was changed outside this editor since you opened it. Saving replaces those changes with yours. Earlier versions stay under History if the node keeps them.`,
          confirmLabel: 'Overwrite',
          danger: true,
        });
        if (!ok) return;
      }
      await fileApi.write(serverId, path, text);
      const now = view.current?.state.doc.toString() ?? text;
      saved.current = text;
      base.current = hashText(text);
      cancelDraftTimer();
      setDraft(null);
      if (now === text) removeDraft(serverId, path);
      else {
        // typed during the save: keep it (the editor is rebuilt from the saved text below)
        carry.current = now;
        writeDraft(serverId, path, now, base.current);
      }
      skipFlush.current = true;
      qc.setQueryData(rawContentKey(serverId, path), text);
      setDirty(now !== text);
      toast(`Saved ${basename(path)}`);
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [serverId, path, canWrite, qc, cancelDraftTimer]);

  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (typeof content.data !== 'string' || !host.current) return;
    saved.current = content.data;
    base.current = hashText(content.data);
    const carried = carry.current;
    carry.current = null;
    setDraft(null); // a banner from another file or an older load must not linger
    purgeDrafts();
    const stored = canWrite ? readDraft(serverId, path) : null;
    if (stored && !carried && stored.content !== content.data)
      setDraft({ ...stored, stale: stored.base !== base.current });
    else if (stored) removeDraft(serverId, path);
    const state = EditorState.create({
      doc: carried ?? content.data,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        foldGutter(),
        drawSelection(),
        history(),
        indentOnInput(),
        bracketMatching(),
        search({ top: true }),
        highlightSelectionMatches(),
        syntaxHighlighting(highlight),
        lang.ext,
        theme,
        EditorState.tabSize.of(2),
        // the editable area is a textbox to assistive tech; give it a name (axe: aria-input-field-name)
        EditorView.contentAttributes.of({ 'aria-label': `Contents of ${basename(path)}` }),
        readOnly.current.of(EditorState.readOnly.of(!canWrite)),
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              void saveRef.current();
              return true;
            },
          },
          { key: 'Mod-/', run: toggleComment },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            const text = u.state.doc.toString();
            const isDirty = text !== saved.current;
            setDirty(isDirty);
            setDraft(null); // editing replaces the stored draft, so the old Restore/Discard no longer applies
            if (canWrite) {
              clearTimeout(draftTimer.current);
              draftTimer.current = setTimeout(() => {
                draftTimer.current = undefined;
                if (isDirty) writeDraft(serverId, path, text, base.current);
                else removeDraft(serverId, path);
              }, DRAFT_DEBOUNCE_MS);
            }
          }
          if (u.docChanged || u.selectionSet) {
            const head = u.state.selection.main.head;
            const line = u.state.doc.lineAt(head);
            setPos({ line: line.number, col: head - line.from + 1, lines: u.state.doc.lines });
          }
        }),
      ],
    });
    const v = new EditorView({ state, parent: host.current });
    view.current = v;
    setPos({ line: 1, col: 1, lines: state.doc.lines });
    // jump once to the requested line (a ref, so it is not an effect dependency: see the render-loop pitfall)
    const jump = jumpTo.current;
    jumpTo.current = undefined;
    if (jump && jump >= 1 && jump <= state.doc.lines) {
      const at = state.doc.line(jump).from;
      v.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
    }
    v.focus();
    return () => {
      // flush a pending draft write before tearing the editor down (not after Discard/save/restore)
      if (draftTimer.current !== undefined) {
        clearTimeout(draftTimer.current);
        draftTimer.current = undefined;
        const text = v.state.doc.toString();
        if (!skipFlush.current && canWrite && text !== saved.current)
          writeDraft(serverId, path, text, base.current);
      }
      skipFlush.current = false;
      v.destroy();
      view.current = null;
    };
  }, [content.data, canWrite, lang, serverId, path]);

  // Unsaved-changes guard: in-app navigation + tab close.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Discard changes?',
      message: `${basename(path)} has unsaved changes.`,
      confirmLabel: 'Discard',
      danger: true,
    }).then((ok) => {
      if (!ok) return blocker.reset();
      // Discard means discard: no draft from this editor
      cancelDraftTimer();
      skipFlush.current = true;
      removeDraft(serverId, path);
      blocker.proceed();
    });
  }, [
    blocker,
    path, // Discard means discard: no draft from this editor
    cancelDraftTimer,
    serverId,
  ]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const dir = parent(path);
  const back = () => nav(`/servers/${serverId}/files${dir === '/' ? '' : dir}`);

  return (
    <>
      <div className="hdr">
        <button type="button" className="ib" aria-label="Back to files" onClick={back}>
          <Icon name="back" />
        </button>
        <div>
          <h2 className="mono" style={{ fontSize: 17 }}>
            {basename(path)}
          </h2>
          <p className="cap mono">{path}</p>
        </div>
        {dirty ? <span className="chip">Unsaved changes</span> : null}
        {!canWrite ? <span className="chip">Read-only</span> : null}
        <span className="grow" />
        <button
          type="button"
          className="pbtn"
          aria-pressed={showHistory}
          onClick={() => setShowHistory(!showHistory)}
          title="Earlier versions of this file"
        >
          <Icon name="clock" size={14} /> History
        </button>
        <button
          type="button"
          className="pbtn"
          onClick={() => view.current && openSearchPanel(view.current)}
          title="Find / replace (Ctrl+F)"
        >
          <Icon name="search" size={14} /> Find
        </button>
        <a
          className="pbtn deskonly"
          href={vscodeUrl(serverId, path)}
          title="Open this file in VS Code (needs the Calagopus extension for VS Code)"
        >
          <Icon name="edit" size={14} /> VS Code
        </a>
        {canWrite ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={!dirty || saving}
            onClick={() => void save()}
            title="Save (Ctrl+S)"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        ) : null}
      </div>
      {draft ? (
        <div className={draft.stale ? 'card ck2 wn' : 'card ck2'} role="status">
          <Icon name="clock" />
          <span className="grow">
            Unsaved changes from {new Date(draft.at).toLocaleString()} were kept in this browser.
            {draft.stale
              ? ' The file has changed on the server since then, so restoring replaces those changes.'
              : ''}
          </span>
          <button
            type="button"
            className="pbtn wh"
            onClick={() => {
              const v = view.current;
              if (v) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: draft.content } });
              setDraft(null);
            }}
          >
            Restore
          </button>
          <button
            type="button"
            className="pbtn ol"
            onClick={() => {
              removeDraft(serverId, path);
              setDraft(null);
            }}
          >
            Discard
          </button>
        </div>
      ) : null}
      {showHistory ? (
        <FileHistory
          serverId={serverId}
          path={path}
          dirty={dirty}
          canWrite={canWrite}
          onClose={() => setShowHistory(false)}
          onRestore={async (text, rev) => {
            try {
              await fileApi.write(serverId, path, text);
              saved.current = text;
              base.current = hashText(text);
              cancelDraftTimer();
              skipFlush.current = true;
              removeDraft(serverId, path);
              setDraft(null);
              setDirty(false);
              qc.setQueryData(rawContentKey(serverId, path), text);
              void qc.invalidateQueries({ queryKey: ['server', serverId, 'files', 'revisions', path] });
              toast(`Restored revision #${rev}`);
              setShowHistory(false);
            } catch (e) {
              toastError(e instanceof ApiError ? e.message : 'Restore failed');
            }
          }}
        />
      ) : null}
      <ConfigSuggestions path={path} />
      {content.isPending ? (
        <Loading label="Loading file">
          <Skeleton h={420} r={14} />
        </Loading>
      ) : content.error ? (
        <ErrorState error={content.error} onRetry={() => content.refetch()} />
      ) : typeof content.data !== 'string' ? (
        <ErrorState error={new ApiError(0, ['The file could not be read as text.'])} onRetry={refetch} />
      ) : content.data.length > MAX_EDIT_BYTES ? (
        <div className="card ck2 wn">
          <Icon name="lock" />
          <span>This file is larger than 5 MB. Download it to edit locally.</span>
        </div>
      ) : (
        <div className="cedit">
          <div ref={host} className="cbody" />
          <div className="cstat">
            <span>
              Ln {pos.line}, Col {pos.col}
            </span>
            <span>{lang.label}</span>
            <span>Spaces: 2</span>
            <span>UTF-8</span>
            <span>{pos.lines} lines</span>
          </div>
        </div>
      )}
    </>
  );
}

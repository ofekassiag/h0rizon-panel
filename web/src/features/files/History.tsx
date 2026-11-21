// File history in the Advanced editor (classic parity): the versions Wings kept of a file. Core routes [Verified:
// openapi 1.2.9]: GET …/files/revisions?file= → {revisions: [{id, user, size, is_snapshot, created}]},
// GET …/files/revisions/{revision}?file= → the text. "Use this version" puts it in the editor; saving stays explicit.
// The design system has no history view: RichDialog with a List (`.lst .lr.on`) and a CodeBlock (`.cbk`) preview.
// Changes compares the picked version with the editor's text now (the stock FileRevisionDiff compares a revision
// with the current file in Monaco's diff editor): a unified line diff from @h0/core/lineDiff, unchanged runs folded.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { diffStats, hunks, lineDiff } from '@h0/core/lineDiff';
import { ago } from '@h0/core/time';
import { Button, EmptyState, RichDialog, Skeleton, ToggleGroup } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import './History.css';

interface Revision {
  id: number;
  user?: { username: string } | null;
  size: number;
  is_snapshot: boolean;
  created: string;
}

export function HistoryDialog({
  id,
  file,
  open,
  onClose,
  onUse,
  current,
}: {
  id: string;
  file: string;
  open: boolean;
  onClose: () => void;
  onUse: (text: string) => void;
  /** The editor's text now, for Changes. */
  current?: string;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const [view, setView] = useState<'version' | 'changes'>('version');
  const list = useQuery({
    queryKey: ['server', id, 'files', 'revisions', file],
    queryFn: async () => {
      const r = await unwrap(
        api.GET('/api/client/servers/{server}/files/revisions', {
          params: { path: { server: id }, query: { file } },
        }),
      );
      return ((r as unknown as { revisions: Revision[] }).revisions ?? []).sort((a, b) =>
        b.created.localeCompare(a.created),
      );
    },
    enabled: open,
    retry: false,
  });
  const body = useQuery({
    queryKey: ['server', id, 'files', 'revision', file, pick],
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/revisions/{revision}', {
        params: { path: { server: id, revision: pick ?? 0 }, query: { file } } as never,
        parseAs: 'text',
      });
      if (!r.response.ok) throw new Error('Couldn’t load that version.');
      return String(r.data ?? '');
    },
    enabled: open && pick !== null,
    retry: false,
  });
  const close = () => {
    setPick(null);
    setView('version');
    onClose();
  };
  const rows = list.data ?? [];
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="lg"
      icon="clock"
      title={`History of ${file.split('/').pop()}`}
      description="Earlier versions of this file. Using one puts it in the editor; nothing changes until you save."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Close
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!body.data && body.data !== ''}
            onClick={() => {
              if (typeof body.data === 'string') onUse(body.data);
              close();
            }}
          >
            Use this version
          </Button>
        </>
      }
    >
      {list.isPending ? (
        <Skeleton w="100%" h={120} />
      ) : list.isError || !rows.length ? (
        <EmptyState icon="clock" small title="No earlier versions">
          {list.isError ? list.error.message : 'Versions show up here after the file is saved.'}
        </EmptyState>
      ) : (
        <div className="h0-hist">
          <div className="lst" role="listbox" aria-label="Versions">
            {rows.map((r) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={pick === r.id}
                className={pick === r.id ? 'lr on' : 'lr'}
                onClick={() => setPick(r.id)}
              >
                <span>
                  <b>{ago(r.created)}</b>
                  <small>
                    {r.user?.username ?? 'Server'} · {bytes(r.size)}
                    {r.is_snapshot ? ' · snapshot' : ''}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <div className="h0-hist-r">
            {typeof current === 'string' ? (
              <ToggleGroup
                label="Show"
                outline
                small
                value={view}
                onChange={setView}
                options={[
                  { value: 'version', label: 'This version' },
                  { value: 'changes', label: 'Changes since' },
                ]}
              />
            ) : null}
            {view === 'changes' && typeof current === 'string' && typeof body.data === 'string' ? (
              <Changes name={file.split('/').pop() ?? file} before={body.data} after={current} />
            ) : (
              <section
                className={body.isError ? 'cbk sm bad' : 'cbk sm'}
                aria-label="Preview"
                aria-busy={body.isFetching}
              >
                <pre>
                  <code>
                    {pick === null
                      ? 'Pick a version to see it.'
                      : body.isError
                        ? body.error.message
                        : (body.data ?? 'Loading…')}
                  </code>
                </pre>
              </section>
            )}
          </div>
        </div>
      )}
    </RichDialog>
  );
}

const MAX_SHOWN = 1500;

/**
 * What changed from `before` (the picked version) to `after` (the editor now): the design system's CodeBlock with
 * diff lines (`.cl.add` / `.cl.rm` with a + / − marker, `data-n` line numbers under `.nums`), unchanged runs folded,
 * at most MAX_SHOWN lines drawn so a huge file can't freeze the dialog.
 */
function Changes({ name, before, after }: { name: string; before: string; after: string }) {
  const { lines, add, del } = useMemo(() => {
    const d = lineDiff(before, after);
    return { lines: hunks(d), ...diffStats(d) };
  }, [before, after]);
  if (!add && !del)
    return <p className="hint">The editor has the same lines as this version (line endings aside).</p>;
  const shown = lines.slice(0, MAX_SHOWN);
  return (
    <section className="cbk sm nums" aria-label="Changes">
      <div className="cbk-h">
        <span className="t">{name}</span>
        <span className="cap" title={`${add} added, ${del} removed in the editor since this version`}>
          +{add} −{del}
        </span>
      </div>
      <pre>
        <code>
          {shown.map((l, i) =>
            l.kind === 'gap' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: diff lines have no id; the list is rebuilt whole
              <span key={i} className="cl mute" data-n="⋯">
                {l.count} unchanged {l.count === 1 ? 'line' : 'lines'}
              </span>
            ) : (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: diff lines have no id; the list is rebuilt whole
                key={i}
                className={l.kind === 'add' ? 'cl add' : l.kind === 'del' ? 'cl rm' : 'cl'}
                data-n={l.kind === 'del' ? l.a : l.b}
              >
                {l.kind === 'same' ? null : (
                  <>
                    <span className="sr">{l.kind === 'add' ? 'Added: ' : 'Removed: '}</span>
                    <span className="mk" aria-hidden="true">
                      {l.kind === 'add' ? '+' : '−'}
                    </span>
                  </>
                )}
                {l.text}
              </span>
            ),
          )}
        </code>
      </pre>
      {lines.length > MAX_SHOWN ? (
        <small className="hint">
          Showing the first {MAX_SHOWN} of {lines.length} lines. Download the file to compare the rest.
        </small>
      ) : null}
    </section>
  );
}

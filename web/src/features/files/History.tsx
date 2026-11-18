// File history in the Advanced editor (classic parity): the versions Wings kept of a file. Core routes [Verified:
// openapi 1.2.9]: GET …/files/revisions?file= → {revisions: [{id, user, size, is_snapshot, created}]},
// GET …/files/revisions/{revision}?file= → the text. "Use this version" puts it in the editor; saving stays explicit.
// The design system has no history view: RichDialog with a List (`.lst .lr.on`) and a CodeBlock (`.cbk`) preview.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { ago } from '@h0/core/time';
import { Button, EmptyState, RichDialog, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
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
}: {
  id: string;
  file: string;
  open: boolean;
  onClose: () => void;
  onUse: (text: string) => void;
}) {
  const [pick, setPick] = useState<number | null>(null);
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
        </div>
      )}
    </RichDialog>
  );
}

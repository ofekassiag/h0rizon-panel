import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { bytes } from '@/lib/format';
import { ago } from '@/lib/time';
import { toastError } from '@/stores/toast';
import { filesKey } from './api';

/**
 * File history (Calagopus docs /docs/panel/features/server/files#file-history): Wings keeps revisions of
 * files saved through the panel, either full snapshots or diffs. `GET files/revisions?file=` lists them and
 * `GET files/revisions/{id}?file=` returns that revision's text. 417 = the node or filesystem doesn't
 * support history.
 */
type Revision = {
  id: number;
  user?: { username: string } | null;
  size: number;
  is_snapshot: boolean;
  created: string;
};

export async function readRevision(serverId: string, path: string, revision: number): Promise<string> {
  const r = await api.GET('/api/client/servers/{server}/files/revisions/{revision}', {
    params: { path: { server: serverId, revision }, query: { file: path } },
    parseAs: 'text',
  });
  return unwrap(r as never) as unknown as string;
}

export function FileHistory({
  serverId,
  path,
  dirty,
  canWrite,
  onRestore,
  onClose,
}: {
  serverId: string;
  path: string;
  dirty: boolean;
  canWrite: boolean;
  onRestore: (text: string, revision: number) => Promise<void>;
  onClose: () => void;
}) {
  const [viewing, setViewing] = useState<{ id: number; text: string } | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const list = useQuery({
    queryKey: [...filesKey(serverId), 'revisions', path],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/revisions', {
          params: { path: { server: serverId }, query: { file: path } },
        }),
      ).then((d) => [...(d.revisions as Revision[])].sort((a, b) => b.id - a.id)),
    retry: false,
    staleTime: 0,
  });

  const view = async (rev: Revision) => {
    setLoading(rev.id);
    try {
      setViewing({ id: rev.id, text: await readRevision(serverId, path, rev.id) });
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Could not load that revision');
    } finally {
      setLoading(null);
    }
  };
  const restore = async () => {
    if (!viewing) return;
    const ok = await confirmDialog({
      title: `Restore revision #${viewing.id}?`,
      message: `The file is overwritten with this version${dirty ? ' and your unsaved changes are lost' : ''}. The current version stays in the history.`,
      confirmLabel: 'Restore',
      danger: dirty,
    });
    if (ok) await onRestore(viewing.text, viewing.id);
  };

  return (
    <section className="card" aria-label="File history" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          File history
        </h3>
        <button type="button" className="ib" aria-label="Close file history" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {list.isPending ? (
        <Skeleton h={80} r={10} />
      ) : list.error ? (
        list.error instanceof ApiError && list.error.status === 417 ? (
          <p className="mute">This server's node doesn't keep file history.</p>
        ) : (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        )
      ) : !list.data.length ? (
        <EmptyState>
          No earlier versions yet. Revisions are recorded when the file is saved through the panel.
        </EmptyState>
      ) : (
        <div className="lst" style={{ maxHeight: 260, overflow: 'auto' }}>
          {list.data.map((r) => (
            <div key={r.id} className={viewing?.id === r.id ? 'lr on' : 'lr'}>
              <span className="mono mute">#{r.id}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{r.user?.username ?? 'System'}</b>{' '}
                {r.is_snapshot ? <span className="chip">Full snapshot</span> : null}
                <small title={new Date(r.created).toLocaleString()}>
                  {ago(r.created)} · {bytes(r.size)}
                </small>
              </div>
              <button
                type="button"
                className="pbtn ol"
                disabled={loading !== null}
                onClick={() => void view(r)}
              >
                {loading === r.id ? 'Loading…' : 'View'}
              </button>
            </div>
          ))}
        </div>
      )}
      {viewing ? (
        <>
          <pre
            className="term mono"
            role="region"
            aria-label={`Revision ${viewing.id} content`}
            style={{
              margin: '10px 0 0',
              padding: 12,
              maxHeight: 300,
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {viewing.text}
          </pre>
          {canWrite ? (
            <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="pbtn wh" onClick={() => void restore()}>
                Restore this version
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

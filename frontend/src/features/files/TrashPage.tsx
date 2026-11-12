import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { filesKey } from './api';

/**
 * Server trash (Calagopus docs /docs/panel/features/server/files#trash, 1.2.9). Deletes from the file
 * manager land here while trash retention > 0; Wings purges expired entries every 5 minutes.
 * Viewing needs `files.read`; restore / delete permanently / empty need `files.delete`.
 */
type Entry = {
  uuid: string;
  name: string;
  path: string;
  directory: boolean;
  file: boolean;
  size: number;
  deleted: string;
};
const PER_PAGE = 50;
const trashKey = (id: string) => [...filesKey(id), 'trash'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

export function retentionText(server: Pick<ApiServer, 'trash'>): string {
  const t = server.trash;
  const secs = t.custom ? (t.retention ?? 0) : t.defaults.retention;
  if (!secs) return 'The trash is off for this server: deletes are permanent.';
  const days = secs / 86400;
  const span =
    days >= 1
      ? `${Number.isInteger(days) ? days : days.toFixed(1)} day${days === 1 ? '' : 's'}`
      : `${Math.round(secs / 3600)} hours`;
  return `Deleted files are kept for ${span}, then removed automatically.`;
}

export function TrashPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading trash">
        <Skeleton h={200} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'files.read'))
    return <EmptyState>You don't have permission to view this server's files.</EmptyState>;
  return <Trash server={server.data} />;
}

function Trash({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const canDelete = can(server, 'files.delete');
  const list = useQuery({
    queryKey: [...trashKey(id), page],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/trash', {
          params: { path: { server: id }, query: { page, per_page: PER_PAGE } },
        }),
      ).then((d) => d.entries),
  });
  const entries = ((list.data?.data ?? []) as Entry[])
    .slice()
    .sort((a, b) => b.deleted.localeCompare(a.deleted));
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const refresh = () => {
    setSelected(new Set());
    void qc.invalidateQueries({ queryKey: filesKey(id) });
  };
  const sel = entries.filter((e) => selected.has(e.uuid));

  const restore = async (targets: Entry[]) => {
    setBusy(true);
    try {
      const body = (overwrite: boolean, list: Entry[]) => ({
        entries: list.map((e) => ({ uuid: e.uuid })),
        overwrite,
      });
      const r = await unwrap(
        api.POST('/api/client/servers/{server}/files/trash/restore', {
          params: { path: { server: id } },
          body: body(false, targets),
        }),
      );
      let restored = r.restored.length;
      if (r.conflicts.length) {
        const names = r.conflicts.map((c) => targets.find((t) => t.uuid === c.uuid)?.name ?? c.uuid);
        const ok = await confirmDialog({
          title: `${names.length} already exist${names.length === 1 ? 's' : ''}`,
          message: `${names.join(', ')} already exist${names.length === 1 ? 's' : ''} at the original location. Overwrite? The existing files are deleted permanently (not moved to the trash).`,
          confirmLabel: 'Overwrite',
          danger: true,
        });
        if (ok) {
          const again = await unwrap(
            api.POST('/api/client/servers/{server}/files/trash/restore', {
              params: { path: { server: id } },
              body: body(
                true,
                targets.filter((t) => r.conflicts.some((c) => c.uuid === t.uuid)),
              ),
            }),
          );
          restored += again.restored.length;
        }
      }
      if (restored) toast(`Restored ${restored} item${restored === 1 ? '' : 's'}`);
    } catch (e) {
      toastError(errMsg(e, 'Restoring failed'));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const purge = async (targets: Entry[] | 'all') => {
    const n = targets === 'all' ? total : targets.length;
    const ok = await confirmDialog({
      title: targets === 'all' ? 'Empty the trash?' : `Delete ${n} item${n === 1 ? '' : 's'} permanently?`,
      message: 'This cannot be undone.',
      confirmLabel: targets === 'all' ? 'Empty trash' : 'Delete permanently',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await unwrap(
        api.DELETE('/api/client/servers/{server}/files/trash', {
          params: { path: { server: id } },
          body: {
            selector:
              targets === 'all' ? { type: 'all' } : { type: 'uuids', uuids: targets.map((t) => t.uuid) },
          },
        }),
      );
      toast(`Deleted ${r.deleted} item${r.deleted === 1 ? '' : 's'} permanently`);
    } catch (e) {
      toastError(errMsg(e, 'Deleting failed'));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <>
      <div className="hdr">
        <Link className="ib" aria-label="Back to files" to={`/servers/${id}/files`}>
          <Icon name="back" />
        </Link>
        <div className="grow">
          <h2>Trash</h2>
          <p className="mute">{retentionText(server)}</p>
        </div>
        {canDelete && selected.size ? (
          <>
            <button type="button" className="pbtn wh" disabled={busy} onClick={() => void restore(sel)}>
              <Icon name="refresh" size={14} /> Restore {selected.size}
            </button>
            <button type="button" className="pbtn dng" disabled={busy} onClick={() => void purge(sel)}>
              Delete permanently
            </button>
          </>
        ) : null}
        {canDelete ? (
          <button
            type="button"
            className="pbtn ol"
            disabled={busy || !total}
            onClick={() => void purge('all')}
          >
            <Icon name="trash" size={14} /> Empty trash
          </button>
        ) : null}
      </div>
      {list.isPending ? (
        <Skeleton h={200} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !entries.length ? (
        <EmptyState>The trash is empty.</EmptyState>
      ) : (
        <div className="lst">
          {entries.map((e) => (
            <div key={e.uuid} className={selected.has(e.uuid) ? 'lr on' : 'lr'}>
              {canDelete ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected.has(e.uuid)}
                  aria-label={`Select ${e.name}`}
                  className={selected.has(e.uuid) ? 'cb on' : 'cb'}
                  onClick={() =>
                    setSelected((cur) => {
                      const n = new Set(cur);
                      if (n.has(e.uuid)) n.delete(e.uuid);
                      else n.add(e.uuid);
                      return n;
                    })
                  }
                />
              ) : null}
              <Icon name={e.directory ? 'folder' : 'file'} />
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{e.name}</b>
                <small className="mono">{e.path}</small>
              </div>
              <span className="mute">{bytes(e.size)}</span>
              <span className="cap" title={new Date(e.deleted).toLocaleString()}>
                {ago(e.deleted)}
              </span>
              {canDelete ? (
                <button type="button" className="pbtn ol" disabled={busy} onClick={() => void restore([e])}>
                  Restore
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {pages > 1 ? (
        <div className="hdr" style={{ justifyContent: 'center', marginTop: 10 }}>
          <button type="button" className="pbtn ol" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="mute">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="pbtn ol"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      ) : null}
      <p className="cap">
        Only deletes made in the file manager go to the trash. SFTP and in-game deletes are permanent. Trash
        files still count toward the disk limit.
      </p>
    </>
  );
}

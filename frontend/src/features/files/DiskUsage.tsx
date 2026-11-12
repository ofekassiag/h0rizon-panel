import { useQuery } from '@tanstack/react-query';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useResources } from '@/lib/api/queries';
import type { components } from '@/lib/api/schema';
import { bytes } from '@/lib/format';
import { join } from '@/lib/paths';
import { filesKey } from './api';

/**
 * Disk usage (Calagopus 1.2.9 @550027d): `resources.disk_bytes` / `trash_bytes` against `limits.disk` (MiB, 0 =
 * unlimited), and the stock "largest directories" breakdown, which uses `GET files/directory-sizes` (files.read).
 */
type Sizes = components['schemas']['DirectorySizes'];

export type UsageLevel = 'ok' | 'warn' | 'bad';
export const usageLevel = (pct: number): UsageLevel => (pct >= 95 ? 'bad' : pct >= 80 ? 'warn' : 'ok');

/** Usage against a MiB limit; `null` when the disk is unlimited. */
export function diskUsage(used: number, limitMib: number) {
  if (!limitMib || limitMib <= 0) return null;
  const limit = limitMib * 1024 * 1024;
  const pct = Math.min(100, (used / limit) * 100);
  return { limit, pct, level: usageLevel(pct) };
}

export type UsageRow = { key: string; name: string; size: number; share: number; folder: boolean };

/** Children largest first, then the loose files and the folders Wings left out (`other_*`). */
export function usageRows(d: Sizes): UsageRow[] {
  const total = Math.max(1, d.size);
  const rows: UsageRow[] = [...d.children]
    .sort((a, b) => b.size - a.size)
    .map((c) => ({ key: `d:${c.name}`, name: c.name, size: c.size, share: c.size / total, folder: true }));
  if (d.files_size > 0)
    rows.push({
      key: 'files',
      name: 'Files in this folder',
      size: d.files_size,
      share: d.files_size / total,
      folder: false,
    });
  if (d.other_size > 0)
    rows.push({
      key: 'other',
      name: `${d.other_count} smaller folder${d.other_count === 1 ? '' : 's'}`,
      size: d.other_size,
      share: d.other_size / total,
      folder: false,
    });
  return rows;
}

const tone = (l: UsageLevel) => (l === 'bad' ? 'var(--bad)' : l === 'warn' ? 'var(--warn)' : 'var(--accent)');

/** Compact meter shown in the file manager header. Hidden while resources are unavailable. */
export function DiskMeter({ serverId, limitMib }: { serverId: string; limitMib: number }) {
  const r = useResources(serverId).data;
  if (!r) return null;
  const u = diskUsage(r.disk_bytes, limitMib);
  const trashBytes = r.trash_bytes ?? 0;
  const label = u
    ? `${bytes(r.disk_bytes)} of ${bytes(u.limit)} used`
    : `${bytes(r.disk_bytes)} used (no disk limit)`;
  const trash = trashBytes > 0 ? `, ${bytes(trashBytes)} in trash` : '';
  return (
    <div className="dmeter" title={label + trash}>
      <small>
        <span style={u && u.level !== 'ok' ? { color: tone(u.level), fontWeight: 600 } : undefined}>
          {u ? `${bytes(r.disk_bytes)} / ${bytes(u.limit)}` : `${bytes(r.disk_bytes)} used`}
        </span>
        {trashBytes > 0 ? <span className="mute"> · {bytes(trashBytes)} trash</span> : null}
      </small>
      {u ? (
        <div
          className="bar"
          role="meter"
          aria-label="Disk usage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(u.pct)}
          aria-valuetext={label + trash}
        >
          <i style={{ width: `${u.pct}%`, background: tone(u.level) }} />
        </div>
      ) : null}
    </div>
  );
}

export function SpacePanel({
  serverId,
  dir,
  onOpen,
  onClose,
}: {
  serverId: string;
  dir: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const q = useQuery({
    queryKey: [...filesKey(serverId), 'sizes', dir],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/directory-sizes', {
          params: { path: { server: serverId }, query: { directory: dir, depth: 1 } },
        }),
      ).then((d) => d.directory_sizes as Sizes),
    staleTime: 30_000,
    retry: false,
  });
  const d = q.data;
  return (
    <section className="card" aria-label="What's using space" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          What's using space in <span className="mono">{dir}</span>
        </h3>
        <button type="button" className="ib" aria-label="Refresh sizes" onClick={() => void q.refetch()}>
          <Icon name="refresh" size={14} />
        </button>
        <button type="button" className="ib" aria-label="Close space view" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {q.isPending ? (
        <p className="mute">Measuring folders… this can take a while on big servers.</p>
      ) : q.error ? (
        <p className="bad">{q.error instanceof ApiError ? q.error.message : 'Could not measure folders.'}</p>
      ) : !d || !usageRows(d).length ? (
        <p className="mute">This folder is empty.</p>
      ) : (
        <>
          <small className="mute">
            {bytes(d.size)} total · {bytes(d.size_physical)} on disk
            {d.inaccessible_size > 0 ? ` · ${bytes(d.inaccessible_size)} unreadable` : ''}
            {d.truncated ? ' · partial result (folder too large to scan fully)' : ''}
          </small>
          <div className="lst" style={{ marginTop: 8 }}>
            {usageRows(d).map((r) => (
              <div key={r.key} className="lr">
                <Icon name={r.folder ? 'folder' : 'file'} size={14} />
                <div className="grow" style={{ minWidth: 0 }}>
                  {r.folder ? (
                    <button
                      type="button"
                      className="pbtn mono"
                      style={{ padding: 0, background: 'none' }}
                      onClick={() => onOpen(join(dir, r.name))}
                    >
                      {r.name}/
                    </button>
                  ) : (
                    <span className="mute">{r.name}</span>
                  )}
                  <div className="bar" aria-hidden>
                    <i style={{ width: `${Math.max(1, r.share * 100)}%` }} />
                  </div>
                </div>
                <small className="mute" style={{ minWidth: 110, textAlign: 'right' }}>
                  {bytes(r.size)} · {(r.share * 100).toFixed(r.share < 0.1 ? 1 : 0)}%
                </small>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

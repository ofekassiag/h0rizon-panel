import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useConsole } from '@/features/servers/socket';
import { api } from '@/lib/api/client';
import { bytes, percent } from '@/lib/format';
import { toast, toastError } from '@/stores/toast';

/**
 * Running background file operations (compress, extract, pull, copy, backup export) with progress from
 * WS `operation progress`, and Cancel (`DELETE files/operations/{operation}`, files.update), like stock
 * FileOperationsProgress.
 */
export function OperationsPanel({ serverId, canCancel }: { serverId: string; canCancel: boolean }) {
  const ops = useConsole((s) => s.fileOps);
  const [cancelling, setCancelling] = useState<Set<string>>(new Set());
  const entries = Object.entries(ops);
  if (!entries.length) return null;
  const cancel = async (uuid: string) => {
    setCancelling((c) => new Set(c).add(uuid));
    try {
      const r = await api.DELETE('/api/client/servers/{server}/files/operations/{operation}', {
        params: { path: { server: serverId, operation: uuid } },
      });
      if (!r.response.ok) throw new Error();
      toast('Operation cancelled');
    } catch {
      toastError('Could not cancel the operation. It may have just finished.');
      setCancelling((c) => {
        const n = new Set(c);
        n.delete(uuid);
        return n;
      });
    }
  };
  return (
    <section className="card" aria-live="polite" aria-label="File operations">
      <h3 style={{ margin: '0 0 6px' }}>
        {entries.length} background operation{entries.length > 1 ? 's' : ''}
      </h3>
      {entries.map(([uuid, op]) => (
        <div key={uuid} className="mini" style={{ gridTemplateColumns: '1fr 120px 30px', margin: '4px 0' }}>
          <span
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={op.label}
          >
            {op.label}
            <small className="mute" style={{ display: 'block' }}>
              {op.total ? `${bytes(op.done)} of ${bytes(op.total)}` : bytes(op.done)}
              {op.files != null ? ` · ${op.files.toLocaleString()} files` : ''}
            </small>
          </span>
          <div
            className="bar"
            role="progressbar"
            aria-label={op.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={op.total ? percent(op.done, op.total) : undefined}
          >
            <i style={{ width: `${op.total ? percent(op.done, op.total) : 100}%` }} />
          </div>
          {canCancel ? (
            <button
              type="button"
              className="ib"
              aria-label={`Cancel ${op.label}`}
              disabled={cancelling.has(uuid)}
              onClick={() => void cancel(uuid)}
            >
              <Icon name="x" size={14} />
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </section>
  );
}

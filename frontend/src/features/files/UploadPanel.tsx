import { Icon } from '@/components/ui/Icon';
import { bytes, percent } from '@/lib/format';
import { useUploads } from './uploads';

export function UploadPanel({ serverId }: { serverId: string }) {
  const items = useUploads((s) => s.items).filter((u) => u.serverId === serverId);
  const cancel = useUploads((s) => s.cancel);
  const clear = useUploads((s) => s.clearFinished);
  if (!items.length) return null;
  const active = items.filter((u) => u.state === 'queued' || u.state === 'uploading').length;
  return (
    <div className="card" aria-live="polite">
      <div className="hdr" style={{ marginBottom: 6 }}>
        <h3 className="grow">
          {active ? `Uploading ${active} file${active > 1 ? 's' : ''}…` : 'Uploads finished'}
        </h3>
        {!active ? (
          <button type="button" className="pbtn ol" onClick={clear}>
            Clear
          </button>
        ) : null}
      </div>
      {items.map((u) => (
        <div key={u.key} className="mini" style={{ gridTemplateColumns: '1fr 120px 30px', margin: '4px 0' }}>
          <span
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={`${u.directory}/${u.name}`}
          >
            {u.name}
            {u.state === 'error' ? (
              <span className="bad">{u.error}</span>
            ) : u.state === 'uploading' && u.error ? (
              <small className="mute" style={{ display: 'block' }}>
                {u.error}
              </small>
            ) : null}
          </span>
          {u.state === 'uploading' || u.state === 'queued' ? (
            <div className="bar" title={`${bytes(u.loaded)} of ${bytes(u.size)}`}>
              <i style={{ width: `${percent(u.loaded, u.size)}%` }} />
            </div>
          ) : (
            <small className={u.state === 'done' ? '' : 'mute'}>
              {u.state === 'done' ? `✓ ${bytes(u.size)}` : u.state === 'cancelled' ? 'Cancelled' : 'Failed'}
            </small>
          )}
          {u.state === 'uploading' || u.state === 'queued' ? (
            <button
              type="button"
              className="ib"
              aria-label={`Cancel ${u.name}`}
              onClick={() => cancel(u.key)}
            >
              <Icon name="x" size={14} />
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}

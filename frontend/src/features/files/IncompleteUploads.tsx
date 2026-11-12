import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { bytes, percent } from '@/lib/format';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { discardPartial } from './uploads';

/** Wings' list of partial uploads in a folder (`files/list` → `uploads`, schema UploadEntry @ 1.2.9). */
export type PartialUpload = {
  name: string;
  target_name: string;
  directory: string;
  user_name?: string | null;
  uploaded: number;
  total?: number | null;
  resumable: boolean;
  active: boolean;
  updated?: string | null;
};

/**
 * Stock IncompleteUploadsBanner: uploads that stopped (closed tab, lost connection) still hold space on the
 * node. Resume = pick the same file again (it continues where it stopped when this tab started it, and
 * restarts safely otherwise); Discard frees the space.
 */
export function IncompleteUploads({
  serverId,
  directory,
  uploads,
  canUpload,
  onResume,
  onChanged,
}: {
  serverId: string;
  /** The listed folder, in the same form the upload queue sends (entries come from this folder's listing). */
  directory: string;
  uploads: PartialUpload[];
  canUpload: boolean;
  onResume: (file: File) => void;
  onChanged: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [want, setWant] = useState<PartialUpload | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const stalled = uploads.filter((u) => !u.active);
  if (!stalled.length || !canUpload) return null;
  const discard = async (u: PartialUpload) => {
    setBusy(u.target_name);
    try {
      if (!(await discardPartial(serverId, directory, u.target_name))) throw new Error();
      toast(`Discarded the partial upload of ${u.target_name}`);
      onChanged();
    } catch {
      toastError('Could not discard the partial upload.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="card" aria-label="Incomplete uploads" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: '0 0 6px' }}>
        <Icon name="upload" />
        <b className="grow">
          {stalled.length} incomplete upload{stalled.length > 1 ? 's' : ''} in this folder
        </b>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="File to resume"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f || !want) return;
          if (f.name !== want.target_name)
            return void toastError(`Pick ${want.target_name} to resume it (you chose ${f.name}).`);
          onResume(f);
          setWant(null);
        }}
      />
      {stalled.map((u) => (
        <div key={u.name} className="lr">
          <div className="grow" style={{ minWidth: 0 }}>
            <b className="mono">{u.target_name}</b>
            <small className="mute" style={{ display: 'block' }}>
              {bytes(u.uploaded)}
              {u.total ? ` of ${bytes(u.total)} (${percent(u.uploaded, u.total).toFixed(0)}%)` : ''}
              {u.user_name ? ` · by ${u.user_name}` : ''}
              {u.updated ? ` · stopped ${ago(u.updated)}` : ''}
            </small>
          </div>
          {u.resumable ? (
            <button
              type="button"
              className="pbtn ol"
              disabled={busy !== null}
              onClick={() => {
                setWant(u);
                input.current?.click();
              }}
            >
              Resume…
            </button>
          ) : null}
          <button type="button" className="pbtn dng" disabled={busy !== null} onClick={() => void discard(u)}>
            {busy === u.target_name ? 'Discarding…' : 'Discard'}
          </button>
        </div>
      ))}
    </section>
  );
}

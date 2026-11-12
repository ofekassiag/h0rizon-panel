import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { bytes } from '@/lib/format';
import { toast, toastError } from '@/stores/toast';
import { filesKey } from './api';

/**
 * Per-file Details / Fingerprint / Permissions (Calagopus docs files#per-file-actions). `files/stat` for the
 * metadata, `files/fingerprint` (Algorithm enum from wings-api extra.rs @550027d), `files/chmod`.
 */
export const ALGORITHMS = [
  'sha256',
  'sha512',
  'sha1',
  'md5',
  'crc32',
  'sha224',
  'sha384',
  'curseforge',
] as const;
type Algo = (typeof ALGORITHMS)[number];
type Stat = {
  name: string;
  mode: string;
  mode_bits: string;
  size: number;
  size_physical: number;
  mime: string;
  directory: boolean;
  created: string;
  modified: string;
};

/** "644" ↔ rwx flags for owner/group/other. */
export const bitsToFlags = (octal: string) =>
  octal
    .padStart(3, '0')
    .slice(-3)
    .split('')
    .map((d) => {
      const n = Number(d);
      return [!!(n & 4), !!(n & 2), !!(n & 1)];
    });
export const flagsToBits = (f: boolean[][]) =>
  f.map(([r, w, x]) => (r ? 4 : 0) + (w ? 2 : 0) + (x ? 1 : 0)).join('');
export const symbolic = (f: boolean[][], dir: boolean) =>
  (dir ? 'd' : '-') + f.map(([r, w, x]) => `${r ? 'r' : '-'}${w ? 'w' : '-'}${x ? 'x' : '-'}`).join('');

export function FileDetails({
  serverId,
  root,
  name,
  canUpdate,
  onClose,
}: {
  serverId: string;
  root: string;
  name: string;
  canUpdate: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const path = `${root.replace(/\/$/, '')}/${name}`;
  const stat = useQuery({
    queryKey: [...filesKey(serverId), 'stat', path],
    queryFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/files/stat', {
          params: { path: { server: serverId } },
          body: { root, files: [name] },
        }),
      ).then((d) => (d.entries[0] ?? null) as Stat | null),
  });
  const [algo, setAlgo] = useState<Algo>('sha256');
  const [hash, setHash] = useState<{ algo: Algo; value: string } | null>(null);
  const [hashing, setHashing] = useState(false);
  const [flags, setFlags] = useState<boolean[][] | null>(null);
  const s = stat.data;
  const current = s ? bitsToFlags(s.mode_bits) : null;
  const shown = flags ?? current;
  const fingerprint = async () => {
    setHashing(true);
    try {
      const r = await unwrap(
        api.GET('/api/client/servers/{server}/files/fingerprint', {
          params: { path: { server: serverId }, query: { file: path, algorithm: algo as never } },
        }),
      );
      setHash({ algo, value: r.fingerprint });
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Fingerprint failed');
    } finally {
      setHashing(false);
    }
  };
  const chmod = async () => {
    if (!shown) return;
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/files/chmod', {
          params: { path: { server: serverId } },
          body: { root, files: [{ file: name, mode: flagsToBits(shown) }] },
        }),
      );
      toast(`Permissions set to ${flagsToBits(shown)}`);
      setFlags(null);
      void qc.invalidateQueries({ queryKey: filesKey(serverId) });
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Changing permissions failed');
    }
  };
  const row = (label: string, v: React.ReactNode) => (
    <>
      <span>{label}</span>
      <span className="mono" style={{ wordBreak: 'break-all' }}>
        {v}
      </span>
    </>
  );
  return (
    <section className="card" aria-label={`Details for ${name}`} style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          {name}
        </h3>
        <button type="button" className="ib" aria-label="Close details" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      {stat.isPending ? (
        <p className="mute">Loading…</p>
      ) : !s ? (
        <p className="bad">Could not read this entry.</p>
      ) : (
        <>
          <div className="det" style={{ padding: 0, marginTop: 8 }}>
            {row('Path', path)}
            {row('Mode', `${s.mode} (${s.mode_bits})`)}
            {row('Size', `${bytes(s.size)} · ${bytes(s.size_physical)} on disk`)}
            {row('Type', s.mime)}
            {row('Modified', new Date(s.modified).toLocaleString())}
            {row('Created', new Date(s.created).toLocaleString())}
          </div>
          {!s.directory ? (
            <div className="hdr" style={{ marginTop: 10, flexWrap: 'wrap' }}>
              <b>Fingerprint</b>
              <select
                className="sel"
                aria-label="Checksum algorithm"
                value={algo}
                onChange={(e) => setAlgo(e.target.value as Algo)}
              >
                {ALGORITHMS.map((a) => (
                  <option key={a} value={a}>
                    {a === 'curseforge' ? 'CurseForge' : a.toUpperCase()}
                  </option>
                ))}
              </select>
              <button type="button" className="pbtn ol" disabled={hashing} onClick={() => void fingerprint()}>
                {hashing ? 'Computing…' : 'Compute'}
              </button>
              {hash ? (
                <button
                  type="button"
                  className="pbtn mono"
                  title="Copy"
                  style={{ wordBreak: 'break-all', textAlign: 'left' }}
                  onClick={() =>
                    navigator.clipboard?.writeText(hash.value).then(() => toast('Checksum copied'))
                  }
                >
                  {hash.algo}: {hash.value}
                </button>
              ) : null}
            </div>
          ) : null}
          {canUpdate && shown ? (
            <div style={{ marginTop: 10 }}>
              <b>Permissions</b>{' '}
              <span className="mono mute">
                {symbolic(shown, s.directory)} · {flagsToBits(shown)}
              </span>
              <div className="hdr" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                {['Owner', 'Group', 'Other'].map((who, i) => (
                  <span key={who} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <small className="mute">{who}</small>
                    {['Read', 'Write', 'Execute'].map((what, j) => (
                      <button
                        key={what}
                        type="button"
                        role="checkbox"
                        aria-checked={!!shown[i]?.[j]}
                        aria-label={`${who} ${what.toLowerCase()}`}
                        className="swb"
                        onClick={() =>
                          setFlags(shown.map((r, a) => r.map((v, b) => (a === i && b === j ? !v : v))))
                        }
                      >
                        <span className={shown[i]?.[j] ? 'cb on' : 'cb'} /> {what[0]}
                      </button>
                    ))}
                  </span>
                ))}
                <span className="grow" />
                <button
                  type="button"
                  className="pbtn wh"
                  disabled={!flags || flagsToBits(flags) === s.mode_bits.slice(-3)}
                  onClick={() => void chmod()}
                >
                  Apply
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

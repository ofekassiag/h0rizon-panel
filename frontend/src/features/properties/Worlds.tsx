import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { confirmDialog, formDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { fileApi } from '@/features/files/api';
import { useUploads } from '@/features/files/uploads';
import { at } from '@/features/instances/gameRoot';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { toast, toastError } from '@/stores/toast';
import {
  groupWorlds,
  type ImportStep,
  importWorld,
  isWorldArchive,
  validateWorldName,
  WORLD_ARCHIVES,
  type World,
  worldNameFrom,
} from './worldImport';

/**
 * Worlds in the server root: folders that contain a `level.dat`. Paper/Spigot keep the Nether and End as
 * `<world>_nether` / `<world>_the_end` next to it; those are grouped with their world. "Use" sets `level-name`
 * in the form (saved with the normal Save, which backs up server.properties); delete moves the world and its
 * dimensions to the trash and is refused for the active world.
 */
export { groupWorlds, type World } from './worldImport';

export function Worlds({
  serverId,
  root = '/',
  active,
  pending,
  running,
  canEdit,
  canDelete,
  canImport = false,
  onUse,
}: {
  serverId: string;
  /** game root: `/`, or the active instance's folder */
  root?: string;
  /** level-name as saved in server.properties (what the server loads). */
  active: string;
  /** level-name in the form (unsaved "Use"). */
  pending?: string;
  running: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** files.create + files.archive + files.update + files.delete */
  canImport?: boolean;
  onUse: (name: string) => void;
}) {
  const qc = useQueryClient();
  const key = ['server', serverId, 'files', 'worlds', root];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const list = await unwrap(
        api.GET('/api/client/servers/{server}/files/list', {
          params: { path: { server: serverId }, query: { directory: root, page: 1, per_page: 200 } as never },
        }),
      );
      const dirs = (list.entries.data as { name: string; directory: boolean }[])
        .filter((e) => e.directory && !e.name.startsWith('.'))
        .slice(0, 60)
        .map((e) => e.name);
      const hits = await Promise.all(
        dirs.map((d) =>
          api
            .POST('/api/client/servers/{server}/files/stat', {
              params: { path: { server: serverId } },
              body: { root: at(root, d), files: ['level.dat'] },
            })
            .then((r) => (r.response.ok && (r.data?.entries?.length ?? 0) > 0 ? d : null))
            .catch(() => null),
        ),
      );
      return groupWorlds(hits.filter((x): x is string => !!x));
    },
    retry: false,
    staleTime: 30_000,
  });

  const download = async (w: World) => {
    try {
      const url = await fileApi.downloadUrl(serverId, root, [w.name, ...w.dims], true);
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      a.click();
      toast('Preparing the world download…');
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Download failed');
    }
  };
  const remove = async (w: World) => {
    const ok = await confirmDialog({
      title: `Delete the world “${w.name}”?`,
      message: `${[w.name, ...w.dims].join(', ')} go${w.dims.length ? '' : 'es'} to the server trash. Make a backup first if you might want it back later.`,
      confirmLabel: 'Delete world',
      danger: true,
    });
    if (!ok) return;
    try {
      await fileApi.remove(serverId, root, [w.name, ...w.dims], false);
      toast(`Deleted ${w.name}`);
      void qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Delete failed');
    }
  };

  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<{ s: ImportStep; dir: string } | null>(null);
  const up = useUploads((st) =>
    step ? st.items.find((u) => u.serverId === serverId && u.directory === step.dir) : undefined,
  );
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!isWorldArchive(f.name)) return void toastError(`Choose an archive (${WORLD_ARCHIVES.join(', ')}).`);
    const taken = new Set((q.data ?? []).flatMap((w) => [w.name, ...w.dims]));
    const res = await formDialog({
      title: 'Import a world',
      message: `${f.name} is uploaded, extracted and moved to a new folder. Nothing that exists is replaced.`,
      input: {
        label: 'Folder name',
        value: worldNameFrom(f.name),
        validate: (v) =>
          validateWorldName(v) ?? (taken.has(v.trim()) ? 'A world with that name exists.' : null),
      },
      confirmLabel: 'Upload and import',
    });
    if (!res) return;
    const name = res.value.trim();
    try {
      const placed = await importWorld(serverId, f, name, (s, dir) => setStep({ s, dir }), root);
      toast(`Imported ${placed.join(', ')}. Choose Use, save and restart to play it.`);
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : (e as Error).message || 'Import failed');
    } finally {
      setStep(null);
      void qc.invalidateQueries({ queryKey: key });
    }
  };
  const stepText =
    step?.s === 'uploading'
      ? `Uploading… ${up?.size ? Math.floor((up.loaded / up.size) * 100) : 0}%`
      : step?.s === 'extracting'
        ? 'Extracting…'
        : step
          ? 'Moving into place…'
          : '';

  if (q.isPending || q.error || (!q.data?.length && !canImport)) return null;
  return (
    <section className="card" aria-label="Worlds" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: '0 0 8px' }}>
        <h3 className="grow" style={{ margin: 0 }}>
          Worlds
        </h3>
        {stepText ? (
          <small className="mute" role="status">
            {stepText}
          </small>
        ) : null}
        <input
          ref={input}
          type="file"
          accept={WORLD_ARCHIVES.join(',')}
          hidden
          aria-label="World archive"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {canImport ? (
          <button type="button" className="pbtn ol" disabled={!!step} onClick={() => input.current?.click()}>
            <Icon name="upload" size={14} /> Import world
          </button>
        ) : null}
      </div>
      {!q.data.length ? (
        <p className="mute">No worlds yet. Import one, or start the server to create it.</p>
      ) : null}
      <div className="lst">
        {q.data.map((w) => {
          const isActive = w.name === active;
          const isPending = pending !== undefined && w.name === pending && !isActive;
          // never delete while the server runs (it may hold any world open), nor the saved or chosen world
          const lockDelete = isActive || isPending || running;
          return (
            <div key={w.name} className="lr">
              <Icon name="globe" size={14} />
              <div className="grow" style={{ minWidth: 0 }}>
                <b className="mono">{w.name}</b> {isActive ? <span className="chip">Active</span> : null}
                {isPending ? <span className="chip">Selected (save to apply)</span> : null}
                {w.dims.length ? (
                  <small className="mute" style={{ display: 'block' }}>
                    with {w.dims.join(', ')}
                  </small>
                ) : null}
              </div>
              {!isActive && !isPending && canEdit ? (
                <button
                  type="button"
                  className="pbtn ol"
                  title="Sets level-name; save and restart to switch"
                  onClick={() => onUse(w.name)}
                >
                  Use
                </button>
              ) : null}
              <button type="button" className="pbtn ol" onClick={() => void download(w)}>
                <Icon name="download" size={14} /> Download
              </button>
              {canDelete ? (
                <button
                  type="button"
                  className="pbtn dng"
                  disabled={lockDelete}
                  title={
                    running
                      ? 'Stop the server before deleting worlds'
                      : isActive || isPending
                        ? 'Switch to another world first'
                        : undefined
                  }
                  onClick={() => void remove(w)}
                >
                  Delete
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <small className="mute">
        To start a fresh world, set <code>level-name</code> to a new name below and restart; the server
        creates it.
      </small>
    </section>
  );
}

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useUploads } from '@/features/files/uploads';
import { at } from '@/features/instances/gameRoot';
import { api } from '@/lib/api/client';
import { toast, toastError } from '@/stores/toast';

/**
 * Server list icon: Minecraft shows `/server-icon.png` (must be 64×64 PNG) next to the server in the
 * multiplayer list. Any image is cropped to a square and scaled to 64×64 in the browser, then uploaded
 * (signed Wings upload, files.create). The old icon goes to the trash first (files.delete), so it can be restored.
 */
export const ICON_PATH = '/server-icon.png';
export const ICON_SIZE = 64;

/** Centre crop of a w×h image to a square: [sx, sy, side]. */
export function squareCrop(w: number, h: number): [number, number, number] {
  const side = Math.min(w, h);
  return [Math.floor((w - side) / 2), Math.floor((h - side) / 2), side];
}

async function toIconFile(src: File): Promise<File> {
  const bmp = await createImageBitmap(src);
  const [sx, sy, side] = squareCrop(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = ICON_SIZE;
  c.height = ICON_SIZE;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This browser cannot resize images.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, ICON_SIZE, ICON_SIZE);
  bmp.close?.();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not create the PNG.');
  return new File([blob], 'server-icon.png', { type: 'image/png' });
}

export function ServerIcon({
  serverId,
  root = '/',
  canWrite,
  canDelete,
}: {
  serverId: string;
  /** game root: `/`, or the active instance's folder */
  root?: string;
  canWrite: boolean;
  canDelete: boolean;
}) {
  const qc = useQueryClient();
  const add = useUploads((s) => s.add);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const key = ['server', serverId, 'files', 'server-icon', root];
  const icon = useQuery({
    queryKey: key,
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: serverId }, query: { file: at(root, ICON_PATH) } },
        parseAs: 'blob',
      });
      const b = r.data as Blob | undefined;
      return r.response.ok && b && typeof b.size === 'number' && b.size > 0 ? b : null;
    },
    retry: false,
  });
  const [url, setUrl] = useState<string | null>(null);
  // a data: URL, not blob: — the panel CSP allows `img-src 'self' data: https:` only
  useEffect(() => {
    if (!icon.data || typeof FileReader === 'undefined') return setUrl(null);
    let live = true;
    const r = new FileReader();
    r.onload = () => {
      if (live && typeof r.result === 'string' && r.result.startsWith('data:image/')) setUrl(r.result);
    };
    r.readAsDataURL(new Blob([icon.data], { type: 'image/png' }));
    return () => {
      live = false;
    };
  }, [icon.data]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return void toastError('Choose an image file.');
    setBusy(true);
    try {
      const png = await toIconFile(f);
      if (icon.data && canDelete) {
        const del = await api.POST('/api/client/servers/{server}/files/delete', {
          params: { path: { server: serverId } },
          body: { root, files: ['server-icon.png'], permanent: false },
        });
        if (!del.response.ok)
          throw new Error('Could not move the old icon to the trash, so nothing was changed.');
      }
      add(serverId, root, [png], () => {
        toast('Server icon updated. It shows after the next restart.');
        void qc.invalidateQueries({ queryKey: key });
      });
    } catch (e) {
      toastError((e as Error).message || 'Could not set the icon');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-label="Server icon" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <span
          className="tile"
          style={{ width: 64, height: 64, background: 'var(--w2)', borderRadius: 10, overflow: 'hidden' }}
        >
          {url ? (
            <img
              src={url}
              alt="Current server icon"
              width={64}
              height={64}
              style={{ imageRendering: 'pixelated' }}
              onError={() => setUrl(null)}
            />
          ) : (
            <Icon name="box" size={24} />
          )}
        </span>
        <div className="grow">
          <b>Server icon</b>
          <small className="mute" style={{ display: 'block' }}>
            Shown in players' server list. Any image works: it is cropped to a square and resized to 64×64
            PNG.
          </small>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          aria-label="Server icon image"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {canWrite ? (
          <button type="button" className="pbtn ol" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="upload" size={14} /> {url ? 'Change' : 'Upload'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { ApiError, api } from '@/lib/api/client';
import { bytes } from '@/lib/format';
import { basename, parent } from '@/lib/paths';
import { toastError } from '@/stores/toast';
import { fileApi, filesKey } from './api';
import { imageDims, imageType, MAX_PIXELS } from './imageType';

/**
 * Image preview (`?image=<path>`): `files/contents` as a blob (files.read-content), shown through a
 * data: URL because the panel CSP allows `img-src 'self' data: https:` but not blob:. Only raster types
 * by extension; the MIME type is set from the extension, never from the file, and SVG is excluded.
 */
export default function ImageViewer({ serverId, path }: { serverId: string; path: string }) {
  const nav = useNavigate();
  const dir = parent(path);
  const type = imageType(path) ?? 'application/octet-stream';
  const q = useQuery({
    queryKey: [...filesKey(serverId), 'image', path],
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: serverId }, query: { file: path } },
        parseAs: 'blob',
      });
      if (!r.response.ok)
        throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
      const blob = r.data as Blob;
      // refuse decompression bombs before the browser decodes them (header only)
      const head = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
      const d = imageDims(head);
      if (d && d[0] * d[1] > MAX_PIXELS)
        throw new Error(
          `This image is ${d[0]}×${d[1]} pixels, too large to preview safely. Download it instead.`,
        );
      return blob;
    },
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  });
  const [src, setSrc] = useState<string | null>(null);
  const [dims, setDims] = useState<[number, number] | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    let live = true;
    const r = new FileReader();
    r.onload = () => live && typeof r.result === 'string' && setSrc(r.result);
    r.readAsDataURL(new Blob([q.data], { type }));
    return () => {
      live = false;
    };
  }, [q.data, type]);

  const download = async () => {
    try {
      const url = await fileApi.downloadUrl(serverId, dir, [basename(path)], false);
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      a.click();
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Download failed');
    }
  };

  return (
    <>
      <div className="hdr">
        <button
          type="button"
          className="ib"
          aria-label="Back to files"
          onClick={() => nav(`/servers/${serverId}/files${dir === '/' ? '' : dir}`)}
        >
          <Icon name="back" />
        </button>
        <div>
          <h2 className="mono" style={{ fontSize: 17 }}>
            {basename(path)}
          </h2>
          <p className="cap mono">
            {path}
            {q.data ? ` · ${bytes(q.data.size)}` : ''}
            {dims ? ` · ${dims[0]}×${dims[1]}` : ''}
          </p>
        </div>
        <span className="grow" />
        <button type="button" className="pbtn ol" onClick={() => void download()}>
          <Icon name="download" size={14} /> Download
        </button>
      </div>
      {q.error instanceof ApiError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.error ? (
        <div className="card ck2 wn" role="alert">
          <Icon name="x" />
          <span>{q.error.message}</span>
        </div>
      ) : broken ? (
        <div className="card ck2 wn" role="status">
          <Icon name="x" />
          <span>This file can't be shown as an image. Download it instead.</span>
        </div>
      ) : (
        <div className="card imgview" aria-busy={!src}>
          {src ? (
            <img
              src={src}
              alt={basename(path)}
              onLoad={(e) => setDims([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
              onError={() => setBroken(true)}
            />
          ) : (
            <small className="mute">Loading image…</small>
          )}
        </div>
      )}
    </>
  );
}

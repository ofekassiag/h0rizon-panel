import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { levelClass } from '@/lib/ansi';
import { ApiError, api } from '@/lib/api/client';
import { bytes } from '@/lib/format';
import { basename, parent } from '@/lib/paths';
import { redactLine, useRedact } from '@/lib/redact';
import { filesKey } from './api';

export { gunzipSupported, isGzLog } from './gzlog';

/**
 * Read-only viewer for gzipped logs (`?gz=<path>`, e.g. Minecraft's `logs/2026-11-09-1.log.gz`):
 * `files/contents` as a blob (files.read-content), gunzipped in the browser with DecompressionStream.
 * The decompressed text is capped (TEXT_CAP) and at most RENDER_CAP lines are drawn; the filter
 * searches all decoded lines.
 */
export const TEXT_CAP = 16 * 1024 * 1024;
export const RENDER_CAP = 5000;

/** Gunzip a blob to text, stopping after `cap` bytes of output. */
export async function gunzipText(blob: Blob, cap = TEXT_CAP): Promise<{ text: string; truncated: boolean }> {
  // jsdom's Blob has no stream(); browsers always do
  const source =
    typeof blob.stream === 'function'
      ? blob.stream()
      : (new Response(await blob.arrayBuffer()).body as ReadableStream);
  const reader = (source as ReadableStream<BufferSource>)
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  const dec = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      text += dec.decode(value.subarray(0, value.byteLength - (size - cap)));
      await reader.cancel();
      return { text, truncated: true };
    }
    text += dec.decode(value, { stream: true });
  }
  return { text: text + dec.decode(), truncated: false };
}

export default function GzLogViewer({ serverId, path }: { serverId: string; path: string }) {
  const nav = useNavigate();
  const dir = parent(path);
  const redact = useRedact((s) => s.on);
  const [filter, setFilter] = useState('');
  const q = useQuery({
    queryKey: [...filesKey(serverId), 'gz', path],
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: serverId }, query: { file: path } },
        parseAs: 'blob',
      });
      if (!r.response.ok)
        throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
      const blob = r.data as Blob;
      const out = await gunzipText(blob);
      // keep only the lines (not the text too), and drop them when the viewer closes (gcTime 0)
      return { truncated: out.truncated, size: blob.size, lines: out.text.replace(/\n$/, '').split('\n') };
    },
    retry: false,
    staleTime: 60_000,
    gcTime: 0,
  });
  const lower = useMemo(() => (q.data?.lines ?? []).map((l) => l.toLowerCase()), [q.data]);
  const deferred = useDeferredValue(filter);
  const shown = useMemo(() => {
    const lines = q.data?.lines ?? [];
    const f = deferred.trim().toLowerCase();
    const idx: number[] = [];
    for (let i = 0; i < lines.length; i++) if (!f || (lower[i] as string).includes(f)) idx.push(i);
    return {
      hits: idx.length,
      lines: idx.slice(-RENDER_CAP).map((i) => ({ n: i + 1, text: lines[i] as string })),
    };
  }, [q.data, lower, deferred]);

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
            {q.data
              ? ` · ${bytes(q.data.size)} compressed · ${q.data.lines.length.toLocaleString()} lines`
              : ''}
          </p>
        </div>
        <span className="chip">Read-only · gzip</span>
        <span className="grow" />
        <label className="spill" style={{ width: 220 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Filter lines"
            placeholder="Filter lines"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
          />
        </label>
      </div>
      {q.error instanceof ApiError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.error ? (
        <div className="card ck2 wn" role="alert">
          <Icon name="x" />
          <span>This file is not a valid gzip archive. Download it instead.</span>
        </div>
      ) : !q.data ? (
        <div className="card">
          <small className="mute">Decompressing…</small>
        </div>
      ) : (
        <>
          {q.data.truncated || shown.hits > RENDER_CAP ? (
            <p className="cap" role="status">
              {q.data.truncated ? `Only the first ${bytes(TEXT_CAP)} of text were decoded. ` : ''}
              {shown.hits > RENDER_CAP
                ? `Showing the last ${RENDER_CAP.toLocaleString()} of ${shown.hits.toLocaleString()} ${filter.trim() ? 'matching ' : ''}lines; filter to narrow it down.`
                : ''}
            </p>
          ) : null}
          <div className="term" style={{ maxHeight: '70vh', overflow: 'auto' }}>
            {shown.lines.length ? (
              shown.lines.map((l) => (
                <div key={l.n} className={levelClass(l.text)}>
                  <span
                    className="mute"
                    style={{ userSelect: 'none', display: 'inline-block', minWidth: 56 }}
                  >
                    {l.n}
                  </span>
                  {redact ? redactLine(l.text) : l.text}
                </div>
              ))
            ) : (
              <span className="mute">{filter.trim() ? 'No lines match.' : 'The log is empty.'}</span>
            )}
          </div>
        </>
      )}
    </>
  );
}

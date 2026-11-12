import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { basename, parent } from '@/lib/paths';
import { redactLine, useRedact } from '@/lib/redact';
import { filesKey } from './api';

/**
 * Read-only paged view of files too big for the editor (`max_file_manager_view_size`). Uses
 * `GET files/lines?file&start_line&end_line` (files.read-content; 1-based, inclusive; `eof` marks the end).
 * Calagopus logs each page read in the server activity.
 */
export const PAGE_LINES = 500;

/** First line of the page that contains `line` (1-based). */
export const pageStart = (line: number) =>
  Math.max(1, Math.floor((Math.max(1, line) - 1) / PAGE_LINES) * PAGE_LINES + 1);

type Lines = { start_line?: number | null; end_line?: number | null; content: string; eof: boolean };

export default function LinesViewer({ serverId, path }: { serverId: string; path: string }) {
  const nav = useNavigate();
  const dir = parent(path);
  const [start, setStart] = useState(1);
  const [goto, setGoto] = useState('');
  const redact = useRedact((s) => s.on);
  const q = useQuery({
    queryKey: [...filesKey(serverId), 'lines', path, start],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/files/lines', {
          params: {
            path: { server: serverId },
            query: { file: path, start_line: start, end_line: start + PAGE_LINES - 1 },
          },
        }),
      ) as Promise<Lines>,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });
  const d = q.data;
  const lines = d ? d.content.replace(/\n$/, '').split('\n') : [];
  const first = d?.start_line ?? start;
  const empty = d && !d.content;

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
          <p className="cap mono">{path}</p>
        </div>
        <span className="chip">Read-only · large file</span>
        <span className="grow" />
        <form
          className="hdr"
          style={{ margin: 0 }}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(goto);
            if (Number.isInteger(n) && n > 0) setStart(pageStart(n));
          }}
        >
          <label className="spill" style={{ width: 130 }}>
            <input
              aria-label="Go to line"
              placeholder="Go to line"
              inputMode="numeric"
              value={goto}
              onChange={(e) => setGoto(e.target.value.replace(/\D/g, ''))}
            />
          </label>
        </form>
        <button
          type="button"
          className="ib"
          aria-label="Previous lines"
          disabled={start <= 1 || q.isFetching}
          onClick={() => setStart(Math.max(1, start - PAGE_LINES))}
        >
          <Icon name="arrl" size={14} />
        </button>
        <small className="mute" aria-live="polite">
          {d && !empty
            ? `Lines ${first.toLocaleString()}–${(first + lines.length - 1).toLocaleString()}`
            : ''}
          {d?.eof ? ' (end)' : ''}
        </small>
        <button
          type="button"
          className="ib"
          aria-label="Next lines"
          disabled={!d || d.eof || q.isFetching}
          onClick={() => setStart(start + PAGE_LINES)}
        >
          <Icon name="arrr" size={14} />
        </button>
      </div>
      <p className="cap">
        This file is too large for the editor, so it opens here {PAGE_LINES} lines at a time. Download it to
        see everything at once.
      </p>
      {q.error && !d ? (
        <ErrorState
          error={q.error instanceof ApiError ? q.error : new ApiError(0, ['Could not read the file.'])}
          onRetry={() => q.refetch()}
        />
      ) : q.isPending ? (
        <p className="mute">Reading…</p>
      ) : empty ? (
        <p className="mute">
          {start > 1 ? `The file has fewer than ${start.toLocaleString()} lines.` : 'This file is empty.'}
        </p>
      ) : (
        <pre
          className="term mono lines"
          role="region"
          aria-label="File lines"
          style={{ opacity: q.isFetching ? 0.6 : 1 }}
        >
          {lines.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the line number is the identity here
            <div key={first + i}>
              <span className="ln-no" aria-hidden>
                {first + i}
              </span>
              {redact ? redactLine(l) : l}
            </div>
          ))}
        </pre>
      )}
    </>
  );
}

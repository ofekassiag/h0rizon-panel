import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { usePublicSettings } from '@/lib/api/queries';
import { bytes } from '@/lib/format';
import { join, parent } from '@/lib/paths';

/**
 * File search (Calagopus docs /docs/panel/features/server/files#search; stock FileSearchModal @550027d):
 * a name query becomes the glob `**\/*query*`; optional content search returns matching lines with one line of
 * context. Results are relative to the folder searched.
 */
type Entry = { name: string; directory: boolean; size: number; editable?: boolean };
type Block = {
  start_line: number;
  end_line: number;
  content: string;
  matches: { start_byte: number; end_byte: number }[];
};
type ContentMatch = { file: string; truncated: boolean; blocks: Block[] };

/** Splits `content` into plain/highlighted parts using UTF-8 byte offsets. */
export function highlight(
  content: string,
  matches: { start_byte: number; end_byte: number }[],
): { text: string; hit: boolean }[] {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const buf = enc.encode(content);
  const out: { text: string; hit: boolean }[] = [];
  let pos = 0;
  for (const m of [...matches].sort((a, b) => a.start_byte - b.start_byte)) {
    const s = Math.max(pos, Math.min(m.start_byte, buf.length));
    const e = Math.max(s, Math.min(m.end_byte, buf.length));
    if (s > pos) out.push({ text: dec.decode(buf.slice(pos, s)), hit: false });
    if (e > s) out.push({ text: dec.decode(buf.slice(s, e)), hit: true });
    pos = e;
  }
  if (pos < buf.length) out.push({ text: dec.decode(buf.slice(pos)), hit: false });
  return out;
}

/** Line number of a block's first match (blocks include context lines before it). */
export function matchLine(b: Block): number {
  const first = [...b.matches].sort((x, y) => x.start_byte - y.start_byte)[0];
  if (!first) return b.start_line;
  const before = new TextDecoder().decode(new TextEncoder().encode(b.content).slice(0, first.start_byte));
  return b.start_line + (before.match(/\n/g)?.length ?? 0);
}

export function buildSearch(
  dir: string,
  name: string,
  content: string,
  caseInsensitive: boolean,
  maxSize: number,
  canReadContent: boolean,
) {
  const q = name.trim();
  const c = content.trim();
  return {
    root: dir,
    path_filter: q ? { include: [`**/*${q}*`], exclude: [], case_insensitive: caseInsensitive } : null,
    size_filter: null,
    content_filter:
      c && canReadContent
        ? { query: c, max_search_size: maxSize, include_unmatched: false, case_insensitive: caseInsensitive }
        : null,
    match_context: c && canReadContent ? { before: 1, after: 1, max_matches: 3 } : null,
  };
}

export function FileSearch({
  serverId,
  dir,
  canReadContent,
  onOpen,
  onClose,
}: {
  serverId: string;
  dir: string;
  canReadContent: boolean;
  onOpen: (path: string, directory: boolean, line?: number) => void;
  onClose: () => void;
}) {
  const settings = usePublicSettings();
  const maxSize = settings.data?.server?.max_file_manager_content_search_size ?? 5 * 1024 * 1024;
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [ci, setCi] = useState(true);
  const search = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/files/search', {
          params: { path: { server: serverId } },
          body: buildSearch(dir, name, content, ci, maxSize, canReadContent) as never,
        }),
      ).then((d) => ({
        entries: d.entries as Entry[],
        matches: (d.content_matches ?? []) as ContentMatch[],
      })),
  });
  const err =
    search.error instanceof ApiError
      ? search.error.messages.join(' ')
      : search.error
        ? 'Search failed'
        : null;
  const matchFor = (p: string) =>
    search.data?.matches.find((m) => m.file === p || m.file.replace(/^\//, '') === p.replace(/^\//, ''));

  return (
    <section className="card" aria-label="Search files" style={{ marginBottom: 12 }}>
      <form
        className="hdr"
        style={{ margin: 0, flexWrap: 'wrap' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() || content.trim()) search.mutate();
        }}
      >
        <label className="spill grow">
          <Icon name="search" size={14} />
          <input
            aria-label="File name contains"
            placeholder={`Name in ${dir} and below`}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {canReadContent ? (
          <label className="spill grow">
            <Icon name="file" size={14} />
            <input
              aria-label="File content contains"
              placeholder="Text inside files (optional)"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </label>
        ) : null}
        <button type="button" role="checkbox" aria-checked={ci} className="swb" onClick={() => setCi(!ci)}>
          <span className={ci ? 'cb on' : 'cb'} /> Ignore case
        </button>
        <button
          type="submit"
          className="pbtn wh"
          disabled={search.isPending || (!name.trim() && !content.trim())}
        >
          {search.isPending ? 'Searching…' : 'Search'}
        </button>
        <button type="button" className="ib" aria-label="Close search" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </form>
      {content.trim() ? (
        <small className="mute">Content search skips files over {bytes(maxSize)}.</small>
      ) : null}
      {err ? <p className="bad">{err}</p> : null}
      {search.data ? (
        !search.data.entries.length ? (
          <p className="mute">No matches.</p>
        ) : (
          <div className="lst" style={{ marginTop: 8, maxHeight: 420, overflow: 'auto' }}>
            {search.data.entries.map((e) => {
              const path = e.name.startsWith('/') ? e.name : join(dir, e.name);
              const m = matchFor(e.name);
              return (
                <div key={path} className="lr" style={{ alignItems: 'flex-start' }}>
                  <Icon name={e.directory ? 'folder' : 'file'} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <button
                      type="button"
                      className="pbtn"
                      style={{ padding: 0, background: 'none' }}
                      onClick={() =>
                        e.directory || e.editable !== false
                          ? onOpen(path, e.directory)
                          : onOpen(parent(path), true)
                      }
                    >
                      <b className="mono">{path}</b>
                    </button>
                    {m?.blocks.map((b) => (
                      <pre
                        key={`${b.start_line}`}
                        className="term mono"
                        style={{
                          margin: '4px 0 0',
                          padding: '6px 8px',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-all',
                          fontSize: 12,
                        }}
                      >
                        {e.editable !== false && !e.directory ? (
                          <button
                            type="button"
                            className="pbtn mute"
                            style={{ padding: 0, background: 'none', font: 'inherit' }}
                            title="Open the file at this line"
                            onClick={() => onOpen(path, false, matchLine(b))}
                          >
                            {`Line ${matchLine(b)}`} ↗
                          </button>
                        ) : (
                          <span className="mute">
                            {b.start_line === b.end_line
                              ? `Line ${b.start_line}`
                              : `Lines ${b.start_line}-${b.end_line}`}
                          </span>
                        )}
                        {'\n'}
                        {highlight(b.content, b.matches).map((p, i) =>
                          p.hit ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: positional segments
                            <mark key={i}>{p.text}</mark>
                          ) : (
                            p.text
                          ),
                        )}
                      </pre>
                    ))}
                    {m?.truncated ? <small className="mute">More matches not shown</small> : null}
                  </div>
                  {!e.directory ? <small className="mute">{bytes(e.size)}</small> : null}
                </div>
              );
            })}
          </div>
        )
      ) : null}
    </section>
  );
}

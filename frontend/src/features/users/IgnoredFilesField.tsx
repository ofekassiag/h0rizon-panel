import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, unwrap } from '@/lib/api/client';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';

/** Past this many patterns, counting is manual (stock UI behaviour, docs: subusers#ignored-files). */
const AUTO_LIMIT = 20;
/** `POST files/ignore-matches` accepts at most 32 patterns per call (1.2.9 spec). */
const CHUNK = 32;

export type PatternKind = 'blank' | 'comment' | 'exception' | 'pattern';
export function patternKind(line: string): PatternKind {
  const t = line.trim();
  if (!t) return 'blank';
  if (t.startsWith('#')) return 'comment';
  if (t.startsWith('!')) return 'exception';
  return 'pattern';
}

/** `!server.properties` matches at any depth; warn like the stock UI does. */
export function exceptionHint(line: string): string | null {
  const t = line.trim();
  if (!t.startsWith('!') || t.slice(1).includes('/')) return null;
  return `${t} matches at any depth. Use !/${t.slice(1)} to only match it in the root directory.`;
}

async function countMatches(server: string, patterns: string[]): Promise<(number | null)[]> {
  const out: (number | null)[] = [];
  for (let i = 0; i < patterns.length; i += CHUNK) {
    const r = await unwrap(
      api.POST('/api/client/servers/{server}/files/ignore-matches', {
        params: { path: { server } },
        body: { patterns: patterns.slice(i, i + CHUNK) },
      }),
    );
    out.push(...r.counts);
  }
  return out;
}

export function IgnoredFilesField({
  server,
  value,
  onChange,
  disabled,
  error,
}: {
  server: ApiServer;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  error?: string | null;
}) {
  const lines = value.split('\n');
  const countable = lines.filter((l) => patternKind(l) === 'pattern').map((l) => l.trim());
  const canCount = can(server, 'files.read');
  const auto = countable.length <= AUTO_LIMIT;
  const [debounced, setDebounced] = useState(countable);
  const [manual, setManual] = useState<string[] | null>(null);
  const key = countable.join('\n');
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the joined text, not the array identity
  useEffect(() => {
    const t = setTimeout(() => setDebounced(countable), 400);
    return () => clearTimeout(t);
  }, [key]);
  const target = auto ? debounced : manual;
  const counts = useQuery({
    queryKey: ['server', server.uuid, 'files', 'ignore-matches', target],
    queryFn: () => countMatches(server.uuid, target ?? []),
    enabled: canCount && !!target?.length,
    staleTime: 30_000,
    retry: false,
  });
  const countOf = new Map<string, number | null>();
  for (const [i, pat] of (target ?? []).entries()) countOf.set(pat, counts.data?.[i] ?? null);

  const status = (line: string): { text: string; tone?: 'bad' | 'mute' } | null => {
    const k = patternKind(line);
    if (k === 'blank') return null;
    if (k === 'comment') return { text: 'Comment', tone: 'mute' };
    if (k === 'exception') return { text: 'Exception', tone: 'mute' };
    if (!canCount) return null;
    const pat = line.trim();
    if (!target?.includes(pat)) return auto ? { text: '…', tone: 'mute' } : null;
    if (counts.isFetching && !counts.data) return { text: 'Counting…', tone: 'mute' };
    if (counts.error) return { text: 'Count unavailable', tone: 'mute' };
    const n = countOf.get(pat);
    if (n === null || n === undefined) return { text: 'Invalid pattern', tone: 'bad' };
    return n === 0 ? { text: 'No matches', tone: 'mute' } : { text: `${n} matched` };
  };
  const hints = lines.map(exceptionHint).filter(Boolean) as string[];
  const inherited = !server.is_owner && server.ignored_files.length > 0;

  return (
    <div className="f" style={{ marginTop: 14 }}>
      <label htmlFor="h0-sub-ignored">Ignored files</label>
      <small className="mute" style={{ display: 'block', marginBottom: 6 }}>
        Files and folders matching these patterns are hidden from this subuser (file manager and SFTP).
        gitignore rules: one pattern per line, e.g. <code>*.env</code> or <code>secrets/</code>; a leading{' '}
        <code>/</code> anchors to the server root; <code>!</code> un-hides; <code>#</code> starts a comment;
        later lines win.
      </small>
      <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
        <textarea
          id="h0-sub-ignored"
          className="inp mono grow"
          rows={Math.min(12, Math.max(3, lines.length))}
          value={value}
          placeholder={'*.env\nsecrets/\n!/secrets/public.txt'}
          spellCheck={false}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          style={{ lineHeight: '20px', resize: 'vertical' }}
        />
        {value.trim() ? (
          <div
            className="mono"
            aria-hidden
            style={{
              padding: '7px 0',
              lineHeight: '20px',
              fontSize: 12,
              minWidth: 120,
              whiteSpace: 'nowrap',
            }}
          >
            {lines.map((l, i) => {
              const s = status(l);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: one gutter row per textarea line, positional
                <div key={i} className={s?.tone === 'bad' ? 'bad' : s?.tone === 'mute' ? 'mute' : undefined}>
                  {s?.text ?? ' '}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      {!auto && canCount ? (
        <button
          type="button"
          className="pbtn ol"
          style={{ marginTop: 6 }}
          disabled={counts.isFetching}
          onClick={() => setManual(countable)}
        >
          Count matches
        </button>
      ) : null}
      {hints.map((h) => (
        <small key={h} style={{ display: 'block', color: 'var(--warn)' }}>
          {h}
        </small>
      ))}
      {inherited ? (
        <small className="mute" style={{ display: 'block' }}>
          The paths hidden from you are added on top of these automatically when you save; you can't grant
          them away.
        </small>
      ) : null}
      {!canCount ? (
        <small className="mute" style={{ display: 'block' }}>
          Match counts need the files.read permission.
        </small>
      ) : null}
      {error ? <span className="bad">{error}</span> : null}
    </div>
  );
}

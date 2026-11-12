import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { basename, parent } from '@/lib/paths';
import { filesKey } from './api';

/**
 * Read-only SQLite browser (stock FileSqliteQuery @550027d). Every call is `POST files/sqlite-query` with
 * `read_only: true`, so it needs only `files.read-content` + `files.query-raw` (writes would also need
 * `files.update`; H0rizon deliberately doesn't offer them, use old. for that). Limits from core: query ≤ 65535
 * chars, 1–1000 rows, 10 s statement timeout.
 */
type ResultSet = components['schemas']['QueryResultSet'];
type Value = components['schemas']['QueryValue'];

export const quoteIdent = (id: string) => `"${id.replaceAll('"', '""')}"`;
export const TABLES_SQL =
  "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name";
export const browseSql = (table: string, limit: number, offset: number) =>
  `SELECT * FROM ${quoteIdent(table)} LIMIT ${Math.trunc(limit)} OFFSET ${Math.trunc(offset)}`;
export const countSql = (table: string) => `SELECT COUNT(*) FROM ${quoteIdent(table)}`;

export const cellText = (v: Value | undefined) =>
  !v || v.type === 'null' ? null : v.type === 'binary' ? `0x${v.value}` : v.value;

const PAGE = 100;

function run(serverId: string, file: string, query: string, rows = PAGE) {
  return unwrap(
    api.POST('/api/client/servers/{server}/files/sqlite-query', {
      params: { path: { server: serverId } },
      body: { file, query, rows, read_only: true },
    }),
  ).then((d) => d.results as ResultSet[]);
}

const errText = (e: unknown) =>
  e instanceof ApiError ? e.messages.join(' ') || `Query failed (${e.status})` : 'Query failed';

export default function SqliteViewer({ serverId, path }: { serverId: string; path: string }) {
  const nav = useNavigate();
  const dir = parent(path);
  const key = [...filesKey(serverId), 'sqlite', path];
  const [table, setTable] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<'browse' | 'sql'>('browse');

  const tables = useQuery({
    queryKey: [...key, 'tables'],
    queryFn: () =>
      run(serverId, path, TABLES_SQL, 1000).then((r) =>
        (r[0]?.rows ?? []).map((row) => ({
          name: cellText(row[0]) ?? '',
          view: cellText(row[1]) === 'view',
        })),
      ),
    retry: false,
  });
  const current = table ?? tables.data?.[0]?.name ?? null;
  const rows = useQuery({
    queryKey: [...key, 'rows', current, page],
    queryFn: () => run(serverId, path, browseSql(current ?? '', PAGE, page * PAGE)).then((r) => r[0] ?? null),
    enabled: !!current && mode === 'browse',
    retry: false,
  });
  const count = useQuery({
    queryKey: [...key, 'count', current],
    queryFn: () =>
      run(serverId, path, countSql(current ?? ''), 1).then((r) => {
        // never NaN: NaN !== NaN makes the query look changed on every render
        const n = Number(cellText(r[0]?.rows[0]?.[0]));
        return Number.isFinite(n) ? n : null;
      }),
    enabled: !!current && mode === 'browse',
    retry: false,
  });
  const total = count.data;
  const pages = total != null ? Math.max(1, Math.ceil(total / PAGE)) : null;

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
        <span className="chip">Read-only</span>
        <span className="grow" />
        <div className="seg" role="group" aria-label="View">
          {(['browse', 'sql'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? 'on' : undefined}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === 'browse' ? 'Browse' : 'SQL'}
            </button>
          ))}
        </div>
      </div>
      {tables.error ? (
        <div className="card ck2 wn" role="alert">
          <Icon name="bulb" />
          <span>{errText(tables.error)}</span>
        </div>
      ) : mode === 'sql' ? (
        <SqlBox serverId={serverId} path={path} />
      ) : tables.isPending ? (
        <p className="mute">Reading tables…</p>
      ) : !tables.data?.length ? (
        <p className="mute">This database has no tables.</p>
      ) : (
        <div className="sqlv">
          <nav className="lst" aria-label="Tables">
            {tables.data.map((t) => (
              <button
                key={t.name}
                type="button"
                className="lr"
                aria-current={t.name === current ? 'true' : undefined}
                onClick={() => {
                  setTable(t.name);
                  setPage(0);
                }}
              >
                <Icon name={t.view ? 'layers' : 'list'} size={14} />
                <span className="mono grow" style={{ textAlign: 'left', wordBreak: 'break-all' }}>
                  {t.name}
                </span>
              </button>
            ))}
          </nav>
          <section aria-label={`Rows of ${current}`} style={{ minWidth: 0 }}>
            <div className="hdr" style={{ marginTop: 0 }}>
              <b className="mono grow">{current}</b>
              <small className="mute">{total != null ? `${total.toLocaleString()} rows` : ''}</small>
              <button
                type="button"
                className="ib"
                aria-label="Previous page"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <Icon name="arrl" size={14} />
              </button>
              <small className="mute">
                Page {page + 1}
                {pages ? ` of ${pages}` : ''}
              </small>
              <button
                type="button"
                className="ib"
                aria-label="Next page"
                disabled={pages != null ? page + 1 >= pages : (rows.data?.rows.length ?? 0) < PAGE}
                onClick={() => setPage(page + 1)}
              >
                <Icon name="arrr" size={14} />
              </button>
            </div>
            {rows.isPending ? (
              <p className="mute">Loading rows…</p>
            ) : rows.error ? (
              <p className="bad">{errText(rows.error)}</p>
            ) : rows.data ? (
              <ResultTable r={rows.data} />
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}

function SqlBox({ serverId, path }: { serverId: string; path: string }) {
  const [sql, setSql] = useState('SELECT * FROM sqlite_master;');
  const q = useMutation({ mutationFn: (s: string) => run(serverId, path, s, 1000) });
  return (
    <section aria-label="SQL query">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (sql.trim()) q.mutate(sql);
        }}
      >
        <textarea
          className="term mono"
          aria-label="SQL"
          value={sql}
          maxLength={65535}
          spellCheck={false}
          rows={5}
          style={{ width: '100%', resize: 'vertical', color: 'var(--text)' }}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (sql.trim()) q.mutate(sql);
            }
          }}
        />
        <div className="hdr">
          <small className="mute grow">
            Runs read-only: changes are refused by the server. Up to 1000 rows, 10 second limit. Ctrl+Enter
            runs.
          </small>
          <button type="submit" className="pbtn wh" disabled={q.isPending || !sql.trim()}>
            {q.isPending ? 'Running…' : 'Run'}
          </button>
        </div>
      </form>
      {q.error ? <p className="bad">{errText(q.error)}</p> : null}
      {q.data?.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one result set per statement, in order
        <ResultTable key={i} r={r} />
      ))}
    </section>
  );
}

export function ResultTable({ r }: { r: ResultSet }) {
  if (!r.columns.length)
    return <p className="mute">Done. {r.rows_affected ? `${r.rows_affected} rows affected.` : ''}</p>;
  return (
    <div className="card" style={{ padding: 0, overflow: 'auto', maxHeight: 560, marginBottom: 12 }}>
      <table className="sqlt">
        <thead>
          <tr>
            {r.columns.map((c, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns may repeat names
              <th key={i} scope="col" title={c.type_name}>
                {c.name}
                <small className="mute"> {c.type_name.toLowerCase()}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: result rows have no stable id
            <tr key={i}>
              {row.map((v, j) => {
                const t = cellText(v);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: positional cells
                  <td key={j} className={t === null ? 'mute' : 'mono'}>
                    {t === null ? 'NULL' : t}
                    {v.type !== 'null' && v.truncated ? <small className="mute"> …</small> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {r.truncated ? (
        <p className="mute" style={{ padding: '6px 12px' }}>
          More rows not shown.
        </p>
      ) : null}
    </div>
  );
}

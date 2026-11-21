// "Browse tables" (design system ServerSettings › Databases: "Browse tables opens a read-only table viewer").
// One viewer for both kinds of database: a classic one on a database host, and one inside a database instance.
// Routes [Verified: openapi 1.2.9; permissions from backend …/explorer/*.rs]:
//   GET  …/databases/{db}/explorer/schema          tables + columns   (databases.query | database-instances.query)
//   POST …/databases/{db}/explorer/rows            {table, schema, limit ≤500, offset}   (same permission)
//   POST …/databases/{db}/explorer/query           {query, rows, read_only}   (*.query-raw); we always send read_only
//   A SQLite file in the server's files has no explorer routes: like the stock sqliteExplorer.ts, its tables and rows
//   come from SQL run through POST …/files/sqlite-query {file, query, rows ≤1000, read_only} (files.read-content +
//   files.query-raw; files.update only when not read_only, which we never send).
// Editing rows and structure (rows/insert|update|delete, tables/*) is left out on purpose: DESIGN_GAPS.
import { api, unwrap } from '@h0/core/api/client';
import type { QueryResultSet as ResultSet, SchemaTable, QueryValue as Value } from '@h0/core/api/types';
import { Alert, Button, DialogTabs, EmptyState, Icon, RichDialog, Skeleton, toast } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/** Which database the viewer opens: a classic one, or one inside a database instance. */
export type DbTarget =
  | { kind: 'classic'; server: string; database: string; name: string }
  | { kind: 'instance'; server: string; instance: string; database: string; name: string }
  | { kind: 'sqlite'; server: string; file: string; name: string };

const PAGE = 50;

export function cellText(v: Value): string {
  if (v.type === 'null') return 'NULL';
  if (v.type === 'binary') return `binary · ${v.value.length > 24 ? `${v.value.slice(0, 24)}…` : v.value}`;
  return v.truncated ? `${v.value}…` : v.value;
}

const quoteIdent = (s: string) => `"${s.replaceAll('"', '""')}"`;

/** Runs read-only SQL on a SQLite file in the server's files; same {data, error} shape as the other calls. */
function sqliteCall(t: Extract<DbTarget, { kind: 'sqlite' }>, query: string, rows: number) {
  return api.POST('/api/client/servers/{server}/files/sqlite-query', {
    params: { path: { server: t.server } },
    body: { file: t.file, query, rows, read_only: true },
  });
}
const text = (v: Value | undefined) => (v && v.type !== 'null' && v.type !== 'binary' ? v.value : '');

async function sqliteSchema(t: Extract<DbTarget, { kind: 'sqlite' }>) {
  const r = await unwrap(
    sqliteCall(
      t,
      "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite!_%' ESCAPE '!' ORDER BY name",
      1000,
    ),
  );
  const set = r.results[0];
  const tables: SchemaTable[] = (set?.rows ?? []).map((row) => ({
    schema: null,
    name: text(row[0]),
    view: text(row[1]) === 'view',
    row_estimate: null,
    columns: [],
  }));
  return { tables, truncated: !!set?.truncated };
}

function schemaCall(t: DbTarget) {
  if (t.kind === 'sqlite') throw new Error('unreachable');
  return t.kind === 'classic'
    ? api.GET('/api/client/servers/{server}/databases/{database}/explorer/schema', {
        params: { path: { server: t.server, database: t.database } },
      })
    : api.GET(
        '/api/client/servers/{server}/databases/instances/{database_instance}/databases/{database}/explorer/schema',
        { params: { path: { server: t.server, database_instance: t.instance, database: t.database } } },
      );
}

type RowsBody = { table: string; schema: string | null; limit: number; offset: number; descending: boolean };

function rowsCall(t: DbTarget, body: RowsBody) {
  if (t.kind === 'sqlite') throw new Error('unreachable');
  return t.kind === 'classic'
    ? api.POST('/api/client/servers/{server}/databases/{database}/explorer/rows', {
        params: { path: { server: t.server, database: t.database } },
        body: body as never,
      })
    : api.POST(
        '/api/client/servers/{server}/databases/instances/{database_instance}/databases/{database}/explorer/rows',
        {
          params: { path: { server: t.server, database_instance: t.instance, database: t.database } },
          body: body as never,
        },
      );
}

function queryCall(t: DbTarget, query: string) {
  if (t.kind === 'sqlite') return sqliteCall(t, query, 200);
  const body = { query, rows: 200, read_only: true };
  return t.kind === 'classic'
    ? api.POST('/api/client/servers/{server}/databases/{database}/explorer/query', {
        params: { path: { server: t.server, database: t.database } },
        body,
      })
    : api.POST(
        '/api/client/servers/{server}/databases/instances/{database_instance}/databases/{database}/explorer/query',
        { params: { path: { server: t.server, database_instance: t.instance, database: t.database } }, body },
      );
}

export function DbExplorer({
  target,
  canQuery,
  onClose,
}: {
  target: DbTarget | null;
  /** The raw-query permission (databases.query-raw / database-instances.query-raw / files.query-raw). */
  canQuery: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'tables' | 'query'>('tables');
  useEffect(() => {
    if (target) setTab('tables');
  }, [target]);
  return (
    <RichDialog
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={`Browse ${target?.name ?? ''}`}
      description="Read only: looking never changes anything."
      icon="layers"
      size="xl"
      tabs={
        canQuery ? (
          <DialogTabs
            label="Browse"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'tables', label: 'Tables' },
              { value: 'query', label: 'SQL' },
            ]}
          />
        ) : undefined
      }
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {target ? tab === 'query' && canQuery ? <QueryPane t={target} /> : <TablesPane t={target} /> : null}
    </RichDialog>
  );
}

function TablesPane({ t }: { t: DbTarget }) {
  const key = [
    'dbx',
    t.kind,
    t.server,
    t.kind === 'instance' ? t.instance : '',
    t.kind === 'sqlite' ? t.file : t.database,
  ];
  const schema = useQuery({
    queryKey: [...key, 'schema'],
    queryFn: () => (t.kind === 'sqlite' ? sqliteSchema(t) : unwrap(schemaCall(t))),
    retry: false,
    staleTime: 30_000,
  });
  const tables = schema.data?.tables ?? [];
  const [pick, setPick] = useState<string | null>(null);
  // Where each page starts: a page can come back short when the server cuts a large result (Wings stops a
  // result set at 4 MiB, `truncated`), so the next one starts after the rows that came, not 50 further.
  const [starts, setStarts] = useState([0]);
  const offset = starts[starts.length - 1] ?? 0;
  const cur = tables.find((x) => tkey(x) === pick) ?? tables[0] ?? null;
  const rows = useQuery({
    queryKey: [...key, 'rows', cur ? tkey(cur) : '', offset],
    queryFn: (): Promise<ResultSet> =>
      t.kind === 'sqlite'
        ? unwrap(
            sqliteCall(
              t,
              `SELECT * FROM ${quoteIdent(cur?.name ?? '')} LIMIT ${PAGE} OFFSET ${offset}`,
              PAGE,
            ),
          ).then((r) => r.results[0] ?? { columns: [], rows: [], rows_affected: 0, truncated: false })
        : unwrap(
            rowsCall(t, {
              table: cur?.name ?? '',
              schema: cur?.schema ?? null,
              limit: PAGE,
              offset,
              descending: false,
            }),
          ).then((r) => r.result),
    enabled: !!cur,
    retry: false,
  });

  if (schema.isPending) return <Skeleton w="100%" h={180} />;
  if (schema.isError)
    return (
      <Alert tone="warn" icon="plug" title="Couldn’t open this database">
        {(schema.error as Error).message}
      </Alert>
    );
  if (!tables.length)
    return (
      <EmptyState icon="layers" title="No tables yet" small>
        Plugins make their tables the first time they start with this database.
      </EmptyState>
    );
  return (
    <div className="h0-dbx">
      <nav className="h0-dbx-t" aria-label="Tables">
        {tables.map((x) => (
          <button
            key={tkey(x)}
            type="button"
            aria-current={cur && tkey(cur) === tkey(x) ? 'true' : undefined}
            onClick={() => {
              setPick(tkey(x));
              setStarts([0]);
            }}
          >
            <Icon name={x.view ? 'eye' : 'list'} size={14} />
            <span>{x.name}</span>
            {x.row_estimate != null ? <small>{x.row_estimate}</small> : null}
          </button>
        ))}
        {schema.data?.truncated ? <small className="hint">Only the first tables are shown.</small> : null}
      </nav>
      <div className="h0-dbx-r">
        {rows.isError ? (
          <Alert tone="warn" title="Couldn’t read this table">
            {(rows.error as Error).message}
          </Alert>
        ) : rows.isPending ? (
          <Skeleton w="100%" h={140} />
        ) : (
          <>
            <Grid r={rows.data} />
            <div className="h0-dbx-pg">
              <span className="hint">
                Rows {offset + 1}–{offset + rows.data.rows.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={starts.length < 2}
                onClick={() => setStarts((x) => x.slice(0, -1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!rows.data.rows.length || (rows.data.rows.length < PAGE && !rows.data.truncated)}
                onClick={() => setStarts((x) => [...x, offset + rows.data.rows.length])}
              >
                Next
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const tkey = (x: SchemaTable) => `${x.schema ?? ''}.${x.name}`;

function Grid({ r }: { r: ResultSet }) {
  if (!r.columns.length)
    return (
      <p className="hint">{r.rows_affected ? `${r.rows_affected} rows affected.` : 'Nothing to show.'}</p>
    );
  if (!r.rows.length) return <p className="hint">This table is empty.</p>;
  return (
    <div className="h0-dbx-g">
      <table>
        <thead>
          <tr>
            {r.columns.map((c) => (
              <th key={c.name} scope="col" title={c.type_name}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: result rows have no id of their own
            <tr key={i}>
              {row.map((v, j) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: cells follow the column order
                <td key={j} className={v.type === 'null' ? 'nul' : undefined}>
                  {cellText(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {r.truncated ? <small className="hint">Some rows or values were cut short.</small> : null}
    </div>
  );
}

function QueryPane({ t }: { t: DbTarget }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ResultSet[] | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      setRes((await unwrap(queryCall(t, q))).results);
    } catch (e) {
      toast({ title: 'The query didn’t run', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="h0-dbx-q">
      <label className="hint" htmlFor="h0-dbx-sql">
        Read-only SQL: SELECT works, anything that changes data is refused.
      </label>
      <textarea
        id="h0-dbx-sql"
        className="inp mono"
        rows={4}
        value={q}
        placeholder="SELECT * FROM players LIMIT 10"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && q.trim()) void run();
        }}
      />
      <div>
        <Button variant="primary" icon="play" busy={busy} disabled={!q.trim()} onClick={() => void run()}>
          Run
        </Button>
      </div>
      {res?.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one result per statement, in order
        <Grid key={i} r={r} />
      ))}
    </div>
  );
}

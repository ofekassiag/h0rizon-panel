// Settings › Databases › Browse tables: a read-only look at a MySQL or PostgreSQL database, built from the design
// system's RichDialog and Table (`.acard.atb` rows, `.pgft` pager). No preview exists for the browser itself
// (DESIGN_GAPS). Routes [Verified: openapi 1.2.9, backend explorer/schema.rs and rows/mod.rs]:
// GET …/databases/{database}/explorer/schema → {tables: [{schema?, name, view, row_estimate?, columns}], truncated};
// POST …/explorer/rows {schema?, table, order_by?, descending, limit ≤ 500, offset} → {result: QueryResultSet}.
// Both need `databases.query`; MongoDB is not supported by core ("querying MongoDB databases is not supported").
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { Alert, EmptyState, IconButton, RichDialog, Select, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

const PER = 50;

interface DbRef {
  uuid: string;
  name: string;
  type: 'mysql' | 'postgres' | 'mongodb';
}
type Cell = { type: 'null' } | { type: 'text' | 'binary'; value: string; truncated: boolean };

/** One cell as text: NULL and binary stay visible as such (people asked what an empty cell meant). */
export function cellText(c: Cell): string {
  if (c.type === 'null') return 'NULL';
  if (c.type === 'binary') return `binary · ${c.value.length > 24 ? `${c.value.slice(0, 24)}…` : c.value}`;
  return c.truncated ? `${c.value}…` : c.value;
}

export const canBrowse = (d: DbRef) => d.type !== 'mongodb';

export function DbBrowser({
  s,
  d,
  open,
  onClose,
}: {
  s: ApiServer;
  d: DbRef;
  open: boolean;
  onClose: () => void;
}) {
  const path = { server: s.uuid_short, database: d.uuid };
  const schema = useQuery({
    queryKey: ['server', s.uuid_short, 'databases', d.uuid, 'schema'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/{database}/explorer/schema', { params: { path } }),
      ),
    enabled: open,
    retry: false,
    staleTime: 30_000,
  });
  const tables = schema.data?.tables ?? [];
  const key = (t: { schema?: string | null; name: string }) => (t.schema ? `${t.schema}.${t.name}` : t.name);
  const [pick, setPick] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const table = tables.find((t) => key(t) === pick) ?? tables[0] ?? null;
  const rows = useQuery({
    queryKey: ['server', s.uuid_short, 'databases', d.uuid, 'rows', table ? key(table) : '', page],
    queryFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases/{database}/explorer/rows', {
          params: { path },
          body: {
            schema: table?.schema ?? null,
            table: table?.name ?? '',
            descending: false,
            limit: PER,
            offset: page * PER,
          } as never,
        }),
      ).then((r) => r.result),
    enabled: open && !!table,
    retry: false,
  });
  const res = rows.data;
  const cols = res?.columns ?? table?.columns.map((c) => ({ name: c.name })) ?? [];
  const list = (res?.rows ?? []) as unknown as Cell[][];
  const est = table?.row_estimate ?? null;
  const more = list.length === PER;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Browse ${d.name}`}
      description="A read-only look at the tables plugins keep in this database."
      icon="layers"
      size="xl"
      context={
        tables.length ? (
          <Select
            label="Table"
            value={table ? key(table) : ''}
            onChange={(v) => {
              setPick(v);
              setPage(0);
            }}
            options={tables.map((t) => ({
              value: key(t),
              label: `${key(t)}${t.view ? ' (view)' : ''}${t.row_estimate != null ? ` · about ${t.row_estimate} rows` : ''}`,
            }))}
          />
        ) : undefined
      }
    >
      {schema.isPending ? (
        <Skeleton w="100%" h={120} />
      ) : schema.isError ? (
        <Alert tone="error" title="Couldn’t read the tables">
          {(schema.error as Error).message}
        </Alert>
      ) : !tables.length ? (
        <EmptyState icon="layers" title="No tables yet" small>
          Plugins create their tables the first time they start.
        </EmptyState>
      ) : (
        <>
          {schema.data?.truncated ? (
            <Alert tone="warn" title="Only the first tables are listed">
              This database has more tables than the browser shows.
            </Alert>
          ) : null}
          <div className="h0-dbx">
            <div
              className="acard atb"
              style={{ ['--cols' as string]: `repeat(${Math.max(cols.length, 1)}, minmax(140px, 1fr))` }}
            >
              <div className="r h">
                {cols.map((c) => (
                  <span key={c.name}>{c.name}</span>
                ))}
              </div>
              {rows.isPending ? (
                [0, 1, 2].map((k) => (
                  <div className="r skr" key={k} aria-hidden="true">
                    {cols.map((c) => (
                      <Skeleton key={c.name} w="70%" h={12} />
                    ))}
                  </div>
                ))
              ) : rows.isError ? (
                <div className="r">
                  <span className="mute">Couldn’t read the rows: {(rows.error as Error).message}</span>
                </div>
              ) : list.length ? (
                list.map((r, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable key in a read-only page
                  <div className="r" key={i}>
                    {r.map((c, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: cells follow the column order
                      <span key={j} className={c.type === 'null' ? 'mute mono' : 'mono'} title={cellText(c)}>
                        {cellText(c)}
                      </span>
                    ))}
                  </div>
                ))
              ) : (
                <div className="r">
                  <span className="mute">{page ? 'No more rows.' : 'This table is empty.'}</span>
                </div>
              )}
            </div>
          </div>
          <div className="pgft">
            <span>
              Rows {list.length ? page * PER + 1 : 0}–{page * PER + list.length}
              {est != null ? ` of about ${est}` : ''}
            </span>
            <span className="grow" />
            <span>Page {page + 1}</span>
            <IconButton
              icon="arrl"
              label="Previous page"
              disabled={page <= 0}
              onClick={() => setPage(page - 1)}
            />
            <IconButton icon="arrr" label="Next page" disabled={!more} onClick={() => setPage(page + 1)} />
          </div>
        </>
      )}
    </RichDialog>
  );
}

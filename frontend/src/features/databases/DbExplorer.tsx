import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState } from '@/components/ui/States';
import { api, unwrap } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

/**
 * Read-only table browser for a classic database (stock pages/server/databases/explorer, read side only):
 * `GET explorer/schema` lists tables, `POST explorer/rows` pages through one (`databases.query`, both
 * verified in backend …/databases/_database_/explorer @ release-1.2.9). Editing rows, tables and raw SQL
 * stay in the classic panel.
 */
type S = components['schemas'];
export type QueryValue = S['QueryValue'];
export const PAGE = 100;

export function cellText(v: QueryValue | undefined): string {
  if (!v || v.type === 'null') return 'NULL';
  if (v.type === 'binary') return `0x${v.value}${v.truncated ? '…' : ''}`;
  return v.truncated ? `${v.value}…` : v.value;
}

export function DbExplorer({ serverId, databaseId }: { serverId: string; databaseId: string }) {
  const p = { server: serverId, database: databaseId };
  const schema = useQuery({
    queryKey: ['server', serverId, 'databases', databaseId, 'explorer', 'schema'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/{database}/explorer/schema', { params: { path: p } }),
      ),
    retry: false,
  });
  const [table, setTable] = useState<S['SchemaTable'] | null>(null);
  const [offset, setOffset] = useState(0);
  const rows = useQuery({
    queryKey: [
      'server',
      serverId,
      'databases',
      databaseId,
      'explorer',
      'rows',
      table?.schema,
      table?.name,
      offset,
    ],
    queryFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases/{database}/explorer/rows', {
          params: { path: p },
          body: { schema: table?.schema ?? null, table: table?.name ?? '', limit: PAGE, offset },
        }),
      ).then((d) => d.result),
    enabled: !!table,
    retry: false,
    placeholderData: keepPreviousData,
  });

  if (schema.error) return <ErrorState error={schema.error} onRetry={() => schema.refetch()} />;
  if (!schema.data) return <small className="mute">Loading tables…</small>;
  const tables = schema.data.tables;
  const r = rows.data;
  return (
    <div style={{ marginTop: 10 }}>
      <div className="hdr" style={{ margin: '0 0 8px' }}>
        <label className="grow" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <small className="mute">Table</small>
          <select
            className="sel"
            value={table ? `${table.schema ?? ''}.${table.name}` : ''}
            onChange={(e) => {
              setTable(tables.find((t) => `${t.schema ?? ''}.${t.name}` === e.target.value) ?? null);
              setOffset(0);
            }}
          >
            <option value="">{tables.length ? 'Choose a table…' : 'No tables'}</option>
            {tables.map((t) => (
              <option key={`${t.schema ?? ''}.${t.name}`} value={`${t.schema ?? ''}.${t.name}`}>
                {t.schema ? `${t.schema}.` : ''}
                {t.name}
                {t.view ? ' (view)' : ''}
                {t.row_estimate != null ? ` · ~${t.row_estimate.toLocaleString()} rows` : ''}
              </option>
            ))}
          </select>
        </label>
        {table ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="pbtn ol"
              disabled={offset === 0 || rows.isFetching}
              onClick={() => setOffset(Math.max(0, offset - PAGE))}
            >
              Previous
            </button>
            <small className="mute" aria-live="polite">
              {r ? `Rows ${(offset + 1).toLocaleString()}–${(offset + r.rows.length).toLocaleString()}` : ''}
            </small>
            <button
              type="button"
              className="pbtn ol"
              disabled={!r || r.rows.length < PAGE || rows.isFetching}
              onClick={() => setOffset(offset + PAGE)}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
      {schema.data.truncated ? <small className="mute">Only the first tables are listed.</small> : null}
      {rows.error ? <ErrorState error={rows.error} onRetry={() => rows.refetch()} /> : null}
      {table && r ? (
        <section
          style={{ overflow: 'auto', maxHeight: '60vh' }}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable
          tabIndex={0}
          aria-label={`Rows of ${table.name}`}
        >
          <table className="mono" style={{ borderCollapse: 'collapse', fontSize: 12.5, width: '100%' }}>
            <thead>
              <tr>
                {r.columns.map((c) => (
                  <th
                    key={c.name}
                    style={{ textAlign: 'left', padding: '4px 8px', whiteSpace: 'nowrap' }}
                    title={c.type_name}
                  >
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable key in a generic browser
                <tr key={offset + i} style={{ borderTop: '1px solid var(--line)' }}>
                  {r.columns.map((c, j) => {
                    const v = row[j];
                    return (
                      <td
                        key={c.name}
                        className={v?.type === 'null' ? 'mute' : undefined}
                        style={{
                          padding: '4px 8px',
                          maxWidth: 320,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={cellText(v)}
                      >
                        {cellText(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!r.rows.length ? <p className="mute">This table is empty.</p> : null}
        </section>
      ) : null}
      <small className="mute" style={{ display: 'block', marginTop: 6 }}>
        Read-only. To edit rows or run SQL, use the classic panel.
      </small>
    </div>
  );
}

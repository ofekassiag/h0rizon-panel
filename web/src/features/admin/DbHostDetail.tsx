// Admin › Databases › a host (T2 per D-031, like a backup target's page): header with kind and the server's version,
// a strip (databases, stored, connect address), and the databases on it with their server, size and lock, each
// deletable behind a typed confirm. A database's username and password come with the list and are never rendered.
// [Verified: openapi 1.2.9 GET /api/admin/database-hosts/{database_host}, …/version → {version}, …/databases
// (page, per_page, search) → AdminServerDatabase, …/databases/sizes → {uuid, name, server, size}[], DELETE
// …/databases/{database} {force}: backend databases/_database_/mod.rs refuses a locked database or a host in
// maintenance unless force.]
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { Button, Checkbox, ConfirmDialog, EmptyState, Icon, IconButton, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { testDbHost } from './DbHostCreate';

interface Host {
  uuid: string;
  name: string;
  type: string;
  deployment_enabled: boolean;
  maintenance_enabled: boolean;
  public_host?: string | null;
  public_port?: number | null;
}
interface Db {
  uuid: string;
  name: string;
  is_locked: boolean;
  created: string;
  server: { uuid: string; name: string; uuid_short?: string };
}
export const dbKind = (t: string) =>
  t === 'mysql' ? 'MySQL' : t === 'postgres' ? 'Postgres' : t === 'mongodb' ? 'MongoDB' : t;
const KEY = ['admin', 'database-hosts'] as const;

export function DbHostDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const qc = useQueryClient();
  const path = { params: { path: { database_host: id } } };
  const q = useQuery({
    queryKey: [...KEY, id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-hosts/{database_host}', path as never)).then(
        (d) => (d as unknown as { database_host: Host }).database_host,
      ),
    retry: false,
  });
  const version = useQuery({
    queryKey: [...KEY, id, 'version'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-hosts/{database_host}/version', path as never)).then(
        (d) => (d as { version: string }).version,
      ),
    retry: false,
  });
  const [find, setFind] = useState('');
  const dbs = useQuery({
    queryKey: [...KEY, id, 'databases', find],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/database-hosts/{database_host}/databases', {
          params: {
            path: { database_host: id },
            query: { page: 1, per_page: 100, ...(find.trim() ? { search: find.trim() } : {}) },
          },
        } as never),
      ).then((d) => (d as unknown as { databases: { total: number; data: Db[] } }).databases),
  });
  const sizes = useQuery({
    queryKey: [...KEY, id, 'sizes'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-hosts/{database_host}/databases/sizes', path as never)).then(
        (d) =>
          new Map(
            (d as { databases: { uuid: string; size: number }[] }).databases.map((x) => [x.uuid, x.size]),
          ),
      ),
    retry: false,
  });
  const [del, setDel] = useState<Db | null>(null);
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/database-hosts/{database_host}/databases/{database}', {
          params: { path: { database_host: id, database: del.uuid } },
          body: { force },
        } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: [...KEY, id] });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This database host couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  const h = q.data;
  if (!h)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={240} h={28} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const list = dbs.data?.data ?? [];
  const stored = sizes.data ? [...sizes.data.values()].reduce((a, b) => a + b, 0) : null;
  const canDelete = canAdmin('database-hosts.delete');
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/databases">
          Databases
        </Link>
        <Icon name="chevr" size={14} />
        <span>{h.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--w2)' }}>
          <Icon name="layers" size={20} />
        </span>
        <div className="grow">
          <h2>
            {h.name}
            {h.maintenance_enabled ? <span className="atag">Maintenance</span> : null}
          </h2>
          <div className="meta">
            <span>{dbKind(h.type)}</span>
            <span>
              {version.isPending
                ? 'Version …'
                : version.isError
                  ? 'Not answering'
                  : `Version ${version.data}`}
            </span>
            <span>{h.deployment_enabled ? 'Taking new databases' : 'Not taking new databases'}</span>
          </div>
        </div>
        <div className="acts">
          <Button variant="outline" icon="refresh" onClick={() => void testDbHost(h.uuid, h.name)}>
            Test connection
          </Button>
        </div>
      </div>
      <div className="astrip">
        <div>
          <small>Databases</small>
          <b>{dbs.data?.total ?? '—'}</b>
        </div>
        <div>
          <small>Stored</small>
          <b>{stored === null ? '—' : bytes(stored, 1)}</b>
        </div>
        <div>
          <small>People connect to</small>
          <b className="mono" style={{ fontSize: 13 }}>
            {h.public_host
              ? `${h.public_host}${h.public_port ? `:${h.public_port}` : ''}`
              : 'Its own address'}
          </b>
        </div>
      </div>
      <div className="atool">
        <div className="spill" style={{ width: 240 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Find a database"
            placeholder="Database name"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 100px 110px 110px 40px' }}
      >
        <div className="r h">
          <span />
          <span>Database</span>
          <span>Server</span>
          <span className="x">Locked</span>
          <span className="x">Size</span>
          <span className="x">Made</span>
          <span />
        </div>
        {dbs.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : dbs.isError ? (
          <div className="erow">
            <b>Databases aren’t available</b>
            {(dbs.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((d) => (
            <div className="r" key={d.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="layers" size={14} />
              </span>
              <span className="nm">
                <b className="mono">{d.name}</b>
              </span>
              <span>
                <Link className="lnk" to="/manage/servers/$id" params={{ id: d.server.uuid }}>
                  {d.server.name}
                </Link>
              </span>
              <span className="x">{d.is_locked ? <span className="atag">Locked</span> : 'No'}</span>
              <span className="x">{sizes.data?.has(d.uuid) ? bytes(sizes.data.get(d.uuid), 1) : '—'}</span>
              <span className="x">{ago(d.created)}</span>
              <span className="acts">
                {canDelete ? (
                  <IconButton
                    icon="trash"
                    label={`Delete ${d.name}`}
                    onClick={() => {
                      setForce(false);
                      setDel(d);
                    }}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="layers" title={find ? 'Nothing matches' : 'No databases on this host'} />
        )}
      </div>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name ?? ''}`}
        description={`The database and everything in it is removed from ${h.name} for good. ${del?.server.name ?? 'Its server'} loses it.`}
        confirmLabel="Delete database"
        typeToConfirm={del?.name}
        busy={busy}
        onConfirm={() => void remove()}
      >
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside */}
        <label className="ckf">
          <Checkbox label="Delete even if locked or in maintenance" checked={force} onChange={setForce} />
          <span>Delete even if it is locked or the host is in maintenance</span>
        </label>
      </ConfirmDialog>
    </div>
  );
}

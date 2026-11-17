// Admin › Infrastructure › Locations, from the admin templates (D-031: T1 list + a Dialog): name and description,
// nodes and servers there, where their backups go; New / Edit in a RichDialog, Delete when no node uses it.
// Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/locations, PATCH/DELETE /api/admin/locations/{location},
// GET /api/admin/locations/counts, GET /api/admin/backup-configurations.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Select,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { adminKey, all } from './api';
import { DuplicateDialog, type DupTarget, dupSimple } from './Duplicate';

interface Loc {
  uuid: string;
  name: string;
  description?: string | null;
  flag?: string | null;
  backup_configuration?: { uuid: string; name: string } | null;
}
const KEY = ['admin', 'locations'] as const;

export function LocationList() {
  const [dup, setDup] = useState<DupTarget | null>(null);
  const qc = useQueryClient();
  const locs = useQuery({ queryKey: KEY, queryFn: () => all<Loc>('/api/admin/locations', 'locations') });
  const counts = useQuery({
    queryKey: [...KEY, 'counts'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/locations/counts')).then(
        (d) =>
          (d as { locations: Record<string, { location_nodes: number; location_servers: number }> })
            .locations,
      ),
    retry: false,
  });
  const backups = useQuery({
    queryKey: ['admin', 'backup-configurations'],
    queryFn: () =>
      all<{ uuid: string; name: string }>('/api/admin/backup-configurations', 'backup_configurations'),
    retry: false,
  });
  const [edit, setEdit] = useState<Loc | 'new' | null>(null);
  const [del, setDel] = useState<Loc | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [backup, setBackup] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (l: Loc | 'new') => {
    setName(l === 'new' ? '' : l.name);
    setDesc(l === 'new' ? '' : (l.description ?? ''));
    setBackup(l === 'new' ? '' : (l.backup_configuration?.uuid ?? ''));
    setEdit(l);
  };
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: KEY });
    await qc.invalidateQueries({ queryKey: adminKey.nodeHealth });
  };
  const save = async () => {
    setBusy(true);
    const body = {
      name: name.trim(),
      description: desc.trim() || null,
      backup_configuration_uuid: backup || null,
    };
    try {
      if (edit === 'new') await unwrap(api.POST('/api/admin/locations', { body: body as never }));
      else if (edit)
        await unwrap(
          api.PATCH('/api/admin/locations/{location}', {
            params: { path: { location: edit.uuid } },
            body: body as never,
          }),
        );
      toast({ title: edit === 'new' ? `${body.name} added` : `${body.name} saved`, tone: 'ok' });
      setEdit(null);
      await refresh();
    } catch (e) {
      toast({ title: 'Couldn’t save the location', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/locations/{location}', { params: { path: { location: del.uuid } } } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await refresh();
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm2">
      <DuplicateDialog key={dup?.url ?? 'none'} target={dup} onOpenChange={(o) => !o && setDup(null)} />
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Locations</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Locations <small>{locs.data?.length ?? ''}</small>
          </h2>
          <p>Where nodes are, so people and the create flow can pick a region.</p>
        </div>
        {canAdmin('locations.create') ? (
          <Button variant="primary" icon="plus" onClick={() => open('new')}>
            New location
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.6fr) 80px 80px minmax(0,1fr) 32px' }}
      >
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">Nodes</span>
          <span className="x">Servers</span>
          <span className="x">Backups go to</span>
          <span />
        </div>
        {locs.isPending ? (
          <Skeleton w="100%" h={120} />
        ) : locs.isError ? (
          <div className="erow">
            <b>Locations aren’t available</b>
            {(locs.error as Error).message}
          </div>
        ) : locs.data.length ? (
          locs.data.map((l) => {
            const c = counts.data?.[l.uuid];
            return (
              <div className="r" key={l.uuid}>
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name="globe" size={14} />
                </span>
                <span className="nm">
                  <Link className="lnk" to="/manage/locations/$id" params={{ id: l.uuid }}>
                    <b>{l.name}</b>
                  </Link>
                  <small>{l.description || 'No description'}</small>
                </span>
                <span className="x">{c?.location_nodes ?? '—'}</span>
                <span className="x">{c?.location_servers ?? '—'}</span>
                <span className={l.backup_configuration ? 'x' : 'x mute'}>
                  {l.backup_configuration?.name ?? 'Each node’s own'}
                </span>
                <span className="acts">
                  {canAdmin('locations.update') || canAdmin('locations.delete') ? (
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${l.name}`} />}
                      items={[
                        ...(canAdmin('locations.update')
                          ? [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => open(l) }]
                          : []),
                        ...(canAdmin('locations.create')
                          ? [
                              {
                                label: 'Duplicate…',
                                icon: 'copy' as const,
                                onSelect: () => setDup(dupSimple('locations', l.uuid, l.name, [...KEY])),
                              },
                            ]
                          : []),
                        ...(canAdmin('locations.delete')
                          ? [
                              { kind: 'separator' as const },
                              {
                                label: 'Delete…',
                                icon: 'trash' as const,
                                danger: true,
                                disabled: (c?.location_nodes ?? 0) > 0,
                                onSelect: () => setDel(l),
                              },
                            ]
                          : []),
                      ]}
                    />
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="globe" title="No locations yet">
            Every node belongs to one; make one before adding a node.
          </EmptyState>
        )}
      </div>
      <span className="hint">A location with nodes can’t be deleted; move its nodes first.</span>
      <RichDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        size="sm"
        icon={edit === 'new' ? 'plus' : 'edit'}
        title={edit === 'new' ? 'New location' : `Edit ${edit ? (edit as Loc).name : ''}`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!name.trim()}
              onClick={() => void save()}
            >
              {edit === 'new' ? 'Create' : 'Save'}
            </Button>
          </>
        }
      >
        <Field label="Name">
          {({ id }) => (
            <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Frankfurt" />
          )}
        </Field>
        <Field label="Description" hint="Optional.">
          {({ id }) => (
            <Input
              id={id}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Hetzner FSN1"
            />
          )}
        </Field>
        <Field label="Backups go to" hint="Servers here use it unless their node sets its own.">
          {({ id }) => (
            <Select
              id={id}
              value={backup}
              onChange={setBackup}
              options={[
                { value: '', label: 'Each node’s own' },
                ...(backups.data ?? []).map((b) => ({ value: b.uuid, label: b.name })),
              ]}
            />
          )}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description="It has no nodes. This can’t be undone."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

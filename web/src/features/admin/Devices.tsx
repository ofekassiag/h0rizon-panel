// Admin › Infrastructure › Devices, from the admin templates (D-031: T1 list + a Dialog), the same shape as Mounts:
// a host device (a GPU, a serial port) passed into servers, with cgroup permissions made of r, w and m
// [Verified: calagopus-panel shared/src/models/device.rs pattern ^[rwm]+$; Wings defaults to "rwm"].
// Routes [Verified: openapi 1.2.9]: GET/POST /api/admin/devices, PATCH/DELETE /api/admin/devices/{device}.
// Which nodes and eggs allow a device: the "Nodes and eggs…" dialog (AllowList.tsx); servers attach in
// Admin › server › Mounts & devices, or users attach user-attachable ones in server Settings › Devices.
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
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AllowDialog } from './AllowList';
import { all } from './api';
import { DuplicateDialog, type DupTarget, dupWithPaths } from './Duplicate';
import { badPath } from './Mounts';

interface Device {
  uuid: string;
  name: string;
  description?: string | null;
  source: string;
  target: string;
  permissions: string;
  user_attachable: boolean;
}
const KEY = ['admin', 'devices'] as const;
type Draft = Omit<Device, 'uuid'>;
const BLANK: Draft = {
  name: '',
  description: '',
  source: '',
  target: '',
  permissions: 'rwm',
  user_attachable: false,
};
const PERMS = [
  ['r', 'Read', 'Servers can read from the device.'],
  ['w', 'Write', 'Servers can write to the device.'],
  ['m', 'Make device files', 'Servers can create the device file (mknod).'],
] as const;

const WORD: Record<string, string> = { r: 'read', w: 'write', m: 'make' };
/** "rwm" → "Read, write, make", in r-w-m order whatever order the panel stored. */
export const permWords = (p: string) => {
  const w = ['r', 'w', 'm']
    .filter((k) => p.includes(k))
    .map((k) => WORD[k])
    .join(', ');
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : 'None';
};
const toggle = (p: string, k: string, on: boolean) =>
  PERMS.map(([c]) => c)
    .filter((c) => (c === k ? on : p.includes(c)))
    .join('');

export function DeviceList() {
  const [dup, setDup] = useState<DupTarget | null>(null);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => all<Device>('/api/admin/devices', 'devices') });
  const [edit, setEdit] = useState<Device | 'new' | null>(null);
  const [del, setDel] = useState<Device | null>(null);
  const [allow, setAllow] = useState<Device | null>(null);
  const [d, setD] = useState<Draft>(BLANK);
  const [busy, setBusy] = useState(false);
  const open = (x: Device | 'new') => {
    setD(x === 'new' ? BLANK : { ...x, description: x.description ?? '' });
    setEdit(x);
  };
  const srcErr = d.source ? badPath(d.source) : null;
  const tgtErr = d.target ? badPath(d.target) : null;
  const save = async () => {
    setBusy(true);
    const body = { ...d, name: d.name.trim(), description: d.description?.trim() || null };
    try {
      if (edit === 'new') await unwrap(api.POST('/api/admin/devices', { body: body as never }));
      else if (edit)
        await unwrap(
          api.PATCH('/api/admin/devices/{device}', {
            params: { path: { device: edit.uuid } },
            body: body as never,
          }),
        );
      toast({ title: `${body.name} saved`, tone: 'ok' });
      setEdit(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t save the device', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/devices/{device}', { params: { path: { device: del.uuid } } } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const row = { padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' };
  return (
    <div className="adm2">
      <DuplicateDialog key={dup?.url ?? 'none'} target={dup} onOpenChange={(o) => !o && setDup(null)} />
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Devices</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Devices <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Hardware on a node that servers can use, like a GPU or a serial port.</p>
        </div>
        {canAdmin('devices.create') ? (
          <Button variant="primary" icon="plus" onClick={() => open('new')}>
            New device
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.2fr) minmax(0,1.4fr) 150px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">On the node → in the server</span>
          <span className="x">Allows</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Devices aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((x) => (
            <div className="r" key={x.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="bolt" size={14} />
              </span>
              <span className="nm">
                <b>{x.name}</b>
                <small>{x.description || (x.user_attachable ? 'Owners can add it' : 'Admins add it')}</small>
              </span>
              <span className="x mono" style={{ fontSize: 12 }}>
                {x.source} → {x.target}
              </span>
              <span className="x">{permWords(x.permissions)}</span>
              <span className="acts">
                {canAdmin('devices.update') || canAdmin('devices.delete') ? (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${x.name}`} />}
                    items={[
                      ...(canAdmin('devices.update')
                        ? [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => open(x) }]
                        : []),
                      { label: 'Nodes and eggs…', icon: 'panel', onSelect: () => setAllow(x) },
                      ...(canAdmin('devices.create')
                        ? [
                            {
                              label: 'Duplicate…',
                              icon: 'copy' as const,
                              onSelect: () => setDup(dupWithPaths('devices', x, [...KEY])),
                            },
                          ]
                        : []),
                      ...(canAdmin('devices.delete')
                        ? [
                            { kind: 'separator' as const },
                            {
                              label: 'Delete…',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () => setDel(x),
                            },
                          ]
                        : []),
                    ]}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="bolt" title="No devices">
            Add one to pass a GPU or other hardware into servers.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        A server can attach a device when its node and egg both allow it (“Nodes and eggs…”); attach it on the
        server’s Mounts &amp; devices tab.
      </span>
      <RichDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        size="sm"
        icon={edit === 'new' ? 'plus' : 'edit'}
        title={edit === 'new' ? 'New device' : `Edit ${edit ? (edit as Device).name : ''}`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!d.name.trim() || !d.source || !d.target || !d.permissions || !!srcErr || !!tgtErr}
              onClick={() => void save()}
            >
              {edit === 'new' ? 'Create' : 'Save'}
            </Button>
          </>
        }
      >
        <Field label="Name">
          {({ id }) => (
            <Input
              id={id}
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
              placeholder="GPU 0"
            />
          )}
        </Field>
        <Field label="Description" hint="Optional.">
          {({ id }) => (
            <Input
              id={id}
              value={d.description ?? ''}
              onChange={(e) => setD({ ...d, description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Device on the node" error={srcErr ?? undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={d.source}
              onChange={(e) => setD({ ...d, source: e.target.value })}
              placeholder="/dev/dri/renderD128"
            />
          )}
        </Field>
        <Field label="Where servers see it" error={tgtErr ?? undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={d.target}
              onChange={(e) => setD({ ...d, target: e.target.value })}
              placeholder="/dev/dri/renderD128"
            />
          )}
        </Field>
        {PERMS.map(([k, label, hint]) => (
          <div className="frow" style={row} key={k}>
            <div className="fl2">
              <b>{label}</b>
              <small>{hint}</small>
            </div>
            <div className="ctl">
              <Switch
                label={label}
                checked={d.permissions.includes(k)}
                onChange={(on) => setD({ ...d, permissions: toggle(d.permissions, k, on) })}
              />
            </div>
          </div>
        ))}
        <div className="frow" style={row}>
          <div className="fl2">
            <b>Owners can add it</b>
            <small>Otherwise only admins attach it to a server.</small>
          </div>
          <div className="ctl">
            <Switch
              label="Owners can add it"
              checked={d.user_attachable}
              onChange={(user_attachable) => setD({ ...d, user_attachable })}
            />
          </div>
        </div>
        {!d.permissions ? <span className="hint">Allow at least one of read, write or make.</span> : null}
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description="Servers stop getting the device after their next restart."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
      <AllowDialog kind="devices" item={allow} onOpenChange={(o) => !o && setAllow(null)} />
    </div>
  );
}

// Admin › Nodes: adding a node and connecting Wings to it (node onboarding), as Dialogs (pick-and-do flows).
// New node: name, location, the address the panel reaches Wings on, SFTP port, memory and disk
// [Verified: openapi 1.2.9 POST /api/admin/nodes → {node}]. Connect Wings, two ways, as the stock UI offers
// [Verified: calagopus-panel frontend NodePairingSection.tsx, lib/domain/node.ts]:
//  - Enrollment command: POST /api/admin/nodes/{node}/enrollment {remote} → {code, expires}; shown once in the
//    AdminDialogs D6 "reveal once" pattern (warn Alert, `.cbk` block with Copy, "I've saved it" gates Done) as
//    `calagopus-wings configure --panel-url <panel> --enroll <code>`. The code works once and expires (30 min).
//  - Pairing code: Wings started without a config waits and prints a code in its logs;
//    POST /api/admin/nodes/{node}/pair {pairing_code, remote}.
// The node's own token (GET /token, POST /reset-token) is never fetched here.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import {
  Alert,
  Button,
  CheckField,
  DialogTabs,
  Field,
  Icon,
  IconButton,
  Input,
  RichDialog,
  Select,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { adminKey, all } from './api';

/** The command a node runs to enroll itself with this panel. */
export const enrollCommand = (panel: string, code: string) =>
  `calagopus-wings configure --panel-url ${panel} --enroll ${code}`;

/** Wings' address must be http(s) with a host; the port is part of it (8080 by default). */
export const badNodeUrl = (u: string) => {
  try {
    const url = new URL(u);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? null
      : 'Use an http:// or https:// address.';
  } catch {
    return 'Use a full address, like https://node1.example.com:8080.';
  }
};

export function NewNodeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const locs = useQuery({
    queryKey: ['admin', 'locations'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/locations', 'locations'),
    enabled: open,
  });
  const [d, setD] = useState({ name: '', location: '', url: '', sftp: '2022', memory: '', disk: '' });
  const [busy, setBusy] = useState(false);
  const urlErr = d.url ? badNodeUrl(d.url.trim()) : null;
  const num = (v: string) => Math.round(Number(v) * 1024);
  const ok =
    d.name.trim() &&
    (d.location || locs.data?.[0]) &&
    d.url &&
    !urlErr &&
    Number(d.memory) > 0 &&
    Number(d.disk) > 0;
  const create = async () => {
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/nodes', {
          body: {
            name: d.name.trim(),
            location_uuid: d.location || locs.data?.[0]?.uuid,
            url: d.url.trim(),
            sftp_port: Number(d.sftp) || 2022,
            memory: num(d.memory),
            disk: num(d.disk),
            deployment_enabled: true,
            maintenance_enabled: false,
          } as never,
        }),
      )) as { node: { uuid: string; name: string } };
      toast({ title: `${r.node.name} added`, description: 'Now connect Wings on that machine.', tone: 'ok' });
      onOpenChange(false);
      setD({ name: '', location: '', url: '', sftp: '2022', memory: '', disk: '' });
      await qc.invalidateQueries({ queryKey: adminKey.nodes });
      await nav({ to: '/manage/nodes/$id', params: { id: r.node.uuid }, search: { connect: 1 } as never });
    } catch (e) {
      toast({ title: 'Couldn’t add the node', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      icon="plus"
      title="Add node"
      description="A machine that runs Wings. You connect Wings to it next."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void create()}>
            Add node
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
            placeholder="node4"
          />
        )}
      </Field>
      <Field label="Location">
        {() => (
          <Select
            label="Location"
            value={d.location || locs.data?.[0]?.uuid || ''}
            onChange={(location) => setD({ ...d, location })}
            options={(locs.data ?? []).map((l) => ({ value: l.uuid, label: l.name }))}
          />
        )}
      </Field>
      <Field
        label="Wings address"
        hint="How the panel reaches Wings, with the port."
        error={urlErr ?? undefined}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            mono
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={d.url}
            onChange={(e) => setD({ ...d, url: e.target.value })}
            placeholder="https://node4.example.com:8080"
          />
        )}
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
        <Field label="SFTP port">
          {({ id }) => (
            <Input
              id={id}
              mono
              inputMode="numeric"
              value={d.sftp}
              onChange={(e) => setD({ ...d, sftp: e.target.value.replace(/\D/g, '') })}
            />
          )}
        </Field>
        <Field label="Memory, GiB">
          {({ id }) => (
            <Input
              id={id}
              inputMode="decimal"
              value={d.memory}
              onChange={(e) => setD({ ...d, memory: e.target.value.replace(/[^\d.]/g, '') })}
              placeholder="32"
            />
          )}
        </Field>
        <Field label="Disk, GiB">
          {({ id }) => (
            <Input
              id={id}
              inputMode="decimal"
              value={d.disk}
              onChange={(e) => setD({ ...d, disk: e.target.value.replace(/[^\d.]/g, '') })}
              placeholder="500"
            />
          )}
        </Field>
      </div>
      {locs.data && !locs.data.length ? (
        <Alert tone="warn" icon="help" title="No locations yet">
          Add a location first; every node belongs to one.
        </Alert>
      ) : null}
    </RichDialog>
  );
}

export function ConnectWingsDialog({
  node,
  open,
  onOpenChange,
}: {
  node: { uuid: string; name: string; url?: string };
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'enroll' | 'pair'>('enroll');
  const [code, setCode] = useState('');
  const [cmd, setCmd] = useState<{ text: string; expires: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = (o: boolean) => {
    if (o) return onOpenChange(true);
    setCmd(null);
    setSaved(false);
    setCode('');
    onOpenChange(false);
  };
  const enroll = async () => {
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/nodes/{node}/enrollment', {
          params: { path: { node: node.uuid } },
          body: { remote: null },
        } as never),
      )) as { code: string; expires: string };
      setCmd({ text: enrollCommand(location.origin, r.code), expires: r.expires });
    } catch (e) {
      toast({ title: 'Couldn’t make the command', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const [probe, setProbe] = useState<{
    version: string;
    container: boolean;
    architecture: string;
    cpu_count: number;
    memory_bytes: number;
    disk_bytes: number;
    api_port: number;
    sftp_port: number;
  } | null>(null);
  const [probing, setProbing] = useState(false);
  // [Verified: openapi 1.2.9] POST /api/admin/nodes/probe {url, pairing_code} → {probe: SetupProbe}: asks the waiting
  // Wings what machine it is on before pairing
  const check = async () => {
    setProbing(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/nodes/probe', { body: { url: node.url, pairing_code: code.trim() } } as never),
      )) as { probe: NonNullable<typeof probe> };
      setProbe(r.probe);
    } catch (e) {
      toast({ title: 'Wings didn’t answer', description: (e as Error).message, tone: 'error' });
    } finally {
      setProbing(false);
    }
  };
  const pair = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.POST('/api/admin/nodes/{node}/pair', {
          params: { path: { node: node.uuid } },
          body: { pairing_code: code.trim(), remote: null },
        } as never),
      );
      toast({ title: `${node.name} paired`, description: 'Wings comes online in a moment.', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: adminKey.nodes });
      close(false);
    } catch (e) {
      toast({ title: 'Pairing failed', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const mins = cmd ? Math.max(1, Math.round((Date.parse(cmd.expires) - Date.now()) / 60_000)) : 0;
  if (cmd)
    return (
      <RichDialog
        open={open}
        onOpenChange={(o) => (o || saved ? close(o) : undefined)}
        size="sm"
        icon="lock"
        iconTone="warn"
        title={`Enrollment command for ${node.name}`}
        description="Run it on the new machine, where Wings is installed."
        footer={
          <Button variant="primary" size="lg" disabled={!saved} onClick={() => close(false)}>
            Done
          </Button>
        }
      >
        <Alert tone="warn" icon="help" title="Shown once">
          It works once and stops working in {mins} {mins === 1 ? 'minute' : 'minutes'}. Close this and you’ll
          need a new one.
        </Alert>
        <div className="cbk sm">
          <div className="cbk-h">
            <span className="t">shell</span>
            <IconButton
              icon="copy"
              label="Copy command"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(cmd.text)
                  .then(() => toast({ title: 'Command copied', tone: 'ok' }))
                  .catch(() => toast({ title: 'Couldn’t copy it', tone: 'error' }))
              }
            />
          </div>
          <pre style={{ overflow: 'visible' }}>
            <code style={{ minWidth: 0 }}>
              <span className="cl" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {cmd.text}
              </span>
            </code>
          </pre>
        </div>
        <CheckField
          checked={saved}
          onChange={setSaved}
          title="I’ve saved it"
          description="Done stays off until this is ticked."
        />
      </RichDialog>
    );
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="sm"
      icon="plug"
      title={`Connect Wings to ${node.name}`}
      description="Wings is the program that runs servers on the machine."
      tabs={
        <DialogTabs
          label="How to connect"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'enroll', label: 'Run a command' },
            { value: 'pair', label: 'Use a pairing code' },
          ]}
        />
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          {mode === 'enroll' ? (
            <Button variant="primary" size="lg" busy={busy} onClick={() => void enroll()}>
              Make command
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!code.trim()}
              onClick={() => void pair()}
            >
              Pair
            </Button>
          )}
        </>
      }
    >
      {mode === 'enroll' ? (
        <p className="mute" style={{ margin: 0, fontSize: 13.5 }}>
          You get a one-time command to run on the machine. Wings sets itself up and connects.
        </p>
      ) : (
        <>
          <p className="mute" style={{ margin: 0, fontSize: 13.5 }}>
            Start Wings without a config file and it waits, printing a code in its logs (
            <span className="mono">journalctl -u wings</span>).
          </p>
          <Field label="Pairing code">
            {({ id }) => (
              <div style={{ display: 'flex', gap: 8 }}>
                <Input
                  id={id}
                  mono
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setProbe(null);
                  }}
                />
                <Button
                  variant="outline"
                  busy={probing}
                  disabled={!code.trim() || !node.url}
                  onClick={() => void check()}
                >
                  Check
                </Button>
              </div>
            )}
          </Field>
          {probe ? (
            <dl className="sum" style={{ margin: 0 }}>
              <div>
                <dt>Wings</dt>
                <dd>
                  {probe.version} · {probe.architecture}
                  {probe.container ? ' · in a container' : ''}
                </dd>
              </div>
              <div>
                <dt>Machine</dt>
                <dd>
                  {probe.cpu_count} threads · {bytes(probe.memory_bytes, 0)} memory ·{' '}
                  {bytes(probe.disk_bytes, 0)} disk
                </dd>
              </div>
              <div>
                <dt>Ports</dt>
                <dd>
                  API {probe.api_port} · SFTP {probe.sftp_port}
                </dd>
              </div>
            </dl>
          ) : null}
        </>
      )}
      <span className="hint" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <Icon name="lock" size={12} />
        The node’s own token is never shown here.
      </span>
    </RichDialog>
  );
}

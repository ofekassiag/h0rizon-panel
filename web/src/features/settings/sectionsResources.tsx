// Settings › Resources: Databases, Network & firewall, Mounts, Devices.
// Routes [Verified: openapi 1.2.9]: GET/POST /databases (+ ?include_password, databases.read-password), /databases/hosts,
// /databases/{db}/size, rotate-password, PATCH {locked}, DELETE; /allocations GET/POST/PATCH {primary, notes}/DELETE;
// /firewall GET/PUT (firewall.read / firewall.update) {rules: [{action allow|deny, protocols tcp|udp, sources, ports|null}]} (rules run top to bottom);
// /mounts and /devices GET/POST/DELETE (attach what node and egg allow; see "Mounts and devices" below).
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import {
  Button,
  Chip,
  ConfirmDialog,
  Dot,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  RichDialog,
  Select,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { firewallNotesKey, putFirewallNote, useFirewallNotes } from '@/api/extrasSettings';
import { DbExplorer, type DbTarget } from '@/features/databases/Explorer';
import { Row, Section } from './kit';

const P = (id: string) => ({ path: { server: id } });
const PAGE = { page: 1, per_page: 100 };
export const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });
const copy = (text: string, what: string) =>
  platform()
    .copy(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }));

/* ---------------- Databases ---------------- */

export interface Db {
  uuid: string;
  database_host_uuid: string;
  type: 'mysql' | 'postgres' | 'mongodb';
  host: string;
  port: number;
  name: string;
  is_locked: boolean;
  username: string;
  password?: string | null;
  created: string;
}
const DB_LABEL = { mysql: 'MySQL', postgres: 'PostgreSQL', mongodb: 'MongoDB' } as const;
export function connString(d: Db, password?: string | null) {
  if (d.type === 'mongodb')
    return `mongodb://${d.username}${password ? `:${password}` : ''}@${d.host}:${d.port}/${d.name}`;
  return `jdbc:${d.type === 'postgres' ? 'postgresql' : 'mysql'}://${d.host}:${d.port}/${d.name}`;
}

export function useDatabases(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'databases'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases', {
          params: { ...P(s.uuid_short), query: { ...PAGE, include_password: false } },
        }),
      ).then((d) => d.databases.data as unknown as Db[]),
    enabled: can(s, 'databases.read'),
    retry: false,
  });
}

export function Databases({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const list = useDatabases(s);
  const [open, setOpen] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [del, setDel] = useState<Db | null>(null);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [browse, setBrowse] = useState<DbTarget | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id, 'databases'] });
  const limit = s.feature_limits.databases;
  const n = list.data?.length ?? 0;
  const reveal = async (d: Db) => {
    try {
      const all = await unwrap(
        api.GET('/api/client/servers/{server}/databases', {
          params: { ...P(id), query: { ...PAGE, include_password: true } },
        }),
      );
      const pw = (all.databases.data as unknown as Db[]).find((x) => x.uuid === d.uuid)?.password;
      if (pw) setShown((m) => ({ ...m, [d.uuid]: pw }));
      return pw ?? null;
    } catch (e) {
      fail('Couldn’t read the password')(e);
      return null;
    }
  };
  const lock = async (d: Db) => {
    try {
      await unwrap(
        api.PATCH('/api/client/servers/{server}/databases/{database}', {
          params: { path: { server: id, database: d.uuid } },
          body: { locked: !d.is_locked },
        }),
      );
      toast({
        title: d.is_locked ? 'Unlocked' : 'Locked',
        description: d.is_locked ? undefined : 'It can’t be deleted until you unlock it.',
        tone: 'ok',
      });
      await refresh();
    } catch (e) {
      fail('That didn’t work')(e);
    }
  };
  const rotate = async (d: Db) => {
    try {
      const r = await unwrap(
        api.POST('/api/client/servers/{server}/databases/{database}/rotate-password', {
          params: { path: { server: id, database: d.uuid } },
        }),
      );
      if (r.password) setShown((m) => ({ ...m, [d.uuid]: r.password as string }));
      toast({ title: 'New password set', description: 'Update it in your plugin configs.', tone: 'ok' });
    } catch (e) {
      fail('Couldn’t rotate the password')(e);
    }
  };
  const menu = (d: Db): MenuEntry[] => [
    ...(can(s, 'databases.query')
      ? [
          {
            label: 'Browse tables',
            icon: 'list',
            onSelect: () => setBrowse({ kind: 'classic', server: id, database: d.uuid, name: d.name }),
          } as MenuEntry,
        ]
      : []),
    {
      label: 'Copy connection string',
      icon: 'copy',
      onSelect: () => void copy(connString(d), 'Connection string'),
    },
    { label: 'Copy username', icon: 'copy', onSelect: () => void copy(d.username, 'Username') },
    ...(can(s, 'databases.update')
      ? [
          { label: 'Rotate password', icon: 'refresh', onSelect: () => void rotate(d) } as MenuEntry,
          { label: d.is_locked ? 'Unlock' : 'Lock', icon: 'lock', onSelect: () => void lock(d) } as MenuEntry,
        ]
      : []),
    ...(can(s, 'databases.delete') && !d.is_locked
      ? [
          { kind: 'separator' } as MenuEntry,
          { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDel(d) } as MenuEntry,
        ]
      : []),
  ];
  return (
    <Section
      id="databases"
      title="Databases"
      sub={
        limit
          ? `SQL databases for plugins. ${n} of ${limit} used.`
          : 'SQL databases for plugins. Your plan doesn’t include any.'
      }
      action={
        can(s, 'databases.create') && limit > 0 ? (
          <Button
            variant="outline"
            size="sm"
            icon="plus"
            disabled={n >= limit}
            onClick={() => setCreate(true)}
          >
            Create database
          </Button>
        ) : undefined
      }
    >
      {list.data?.length ? (
        <div className="sst-db">
          {list.data.map((d) => (
            <DbRow
              key={d.uuid}
              s={s}
              d={d}
              open={open === d.uuid}
              onToggle={() => setOpen((o) => (o === d.uuid ? null : d.uuid))}
              password={shown[d.uuid]}
              onReveal={() => reveal(d)}
              onHide={() => setShown(({ [d.uuid]: _, ...m }) => m)}
              onRotate={() => rotate(d)}
              onLock={() => lock(d)}
              onDelete={() => setDel(d)}
              menu={menu(d)}
            />
          ))}
        </div>
      ) : list.isPending && can(s, 'databases.read') ? null : (
        <Row
          label="No databases yet"
          hint="Plugins like LuckPerms and CoreProtect can store their data in one."
        >
          <span />
        </Row>
      )}
      <CreateDb s={s} open={create} onClose={() => setCreate(false)} onDone={refresh} />
      <DbExplorer target={browse} canQuery={can(s, 'databases.query-raw')} onClose={() => setBrowse(null)} />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={`Delete ${del?.name ?? ''}?`}
        description="The database and everything in it is removed for good. Plugins using it stop working until you point them elsewhere."
        icon="trash"
        tone="bad"
        confirmLabel="Delete database"
        typeToConfirm={del?.name}
        onConfirm={async () => {
          const d = del;
          setDel(null);
          if (!d) return;
          try {
            await unwrap(
              api.DELETE('/api/client/servers/{server}/databases/{database}', {
                params: { path: { server: id, database: d.uuid } },
              }),
            );
            toast({ title: 'Database deleted', tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t delete the database')(e);
          }
        }}
      />
    </Section>
  );
}

function DbRow({
  s,
  d,
  open,
  onToggle,
  password,
  onReveal,
  onHide,
  onRotate,
  onLock,
  onDelete,
  menu,
}: {
  s: ApiServer;
  d: Db;
  open: boolean;
  onToggle: () => void;
  password?: string;
  onReveal: () => Promise<string | null>;
  onHide: () => void;
  onRotate: () => void;
  onLock: () => void;
  onDelete: () => void;
  menu: MenuEntry[];
}) {
  const size = useQuery({
    queryKey: ['server', s.uuid_short, 'databases', d.uuid, 'size'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/{database}/size', {
          params: { path: { server: s.uuid_short, database: d.uuid } },
        }),
      ).then((r) => r.size),
    staleTime: 60_000,
    retry: false,
  });
  const canPw = can(s, 'databases.read-password');
  return (
    <>
      <div>
        <span className="ic3">
          <Icon name="layers" size={16} />
        </span>
        <span style={{ minWidth: 0 }}>
          <button type="button" className="h0-rowbtn" aria-expanded={open} onClick={onToggle}>
            <b>{d.name}</b>
          </button>
          <small>
            {d.host}:{d.port} · {d.username}
          </small>
        </span>
        <span>
          <Chip>{DB_LABEL[d.type] ?? d.type}</Chip>
        </span>
        <span className="mute">{size.data != null ? bytes(size.data) : ''}</span>
        <span className="acts3">
          {d.is_locked ? (
            <Chip>
              <Icon name="lock" size={12} />
              Locked
            </Chip>
          ) : (
            <Button variant="outline" size="sm" onClick={onToggle}>
              {open ? 'Hide details' : 'Details'}
            </Button>
          )}
          <Menu trigger={<IconButton icon="dots" label={`Actions for ${d.name}`} />} items={menu} />
        </span>
      </div>
      {open ? (
        <div className="det">
          <div className="kv">
            <span>Password</span>
            <code className="mono">{password ?? '••••••••••••••••'}</code>
            <span className="acts3">
              {canPw ? (
                <Button variant="ghost" size="sm" onClick={() => (password ? onHide() : void onReveal())}>
                  {password ? 'Hide' : 'Show'}
                </Button>
              ) : null}
              {canPw ? (
                <IconButton
                  icon="copy"
                  label="Copy password"
                  onClick={async () => {
                    const pw = password ?? (await onReveal());
                    if (pw) await copy(pw, 'Password');
                  }}
                />
              ) : null}
            </span>
          </div>
          <div className="kv">
            <span>{d.type === 'mongodb' ? 'URI' : 'JDBC'}</span>
            <code className="mono">{connString(d)}</code>
            <span className="acts3">
              <IconButton
                icon="copy"
                label="Copy JDBC string"
                onClick={() => void copy(connString(d), 'Connection string')}
              />
            </span>
          </div>
          <div className="kv">
            <span>Username</span>
            <code className="mono">{d.username}</code>
            <span />
          </div>
          {d.type === 'mysql' ? (
            // core creates every MySQL user as 'name'@'%' [Verified: shared/src/models/server_database/mod.rs]
            <div className="kv">
              <span>Connections from</span>
              <code className="mono">%</code>
              <span className="mute">any address</span>
            </div>
          ) : null}
          <div className="row3">
            {can(s, 'databases.update') ? (
              <>
                <Button variant="outline" size="sm" icon="refresh" onClick={onRotate}>
                  Rotate password
                </Button>
                <Button variant="outline" size="sm" icon="lock" onClick={onLock}>
                  {d.is_locked ? 'Unlock' : 'Lock'}
                </Button>
              </>
            ) : null}
            {can(s, 'databases.delete') && !d.is_locked ? (
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                style={{ color: 'var(--bad)' }}
                onClick={onDelete}
              >
                Delete…
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function CreateDb({
  s,
  open,
  onClose,
  onDone,
}: {
  s: ApiServer;
  open: boolean;
  onClose: () => void;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const hosts = useQuery({
    queryKey: ['server', id, 'databases', 'hosts'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/databases/hosts', { params: P(id) })).then(
        (d) => d.database_hosts,
      ),
    enabled: open,
    retry: false,
  });
  const [name, setName] = useState('');
  const [host, setHost] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const usable = (hosts.data ?? []).filter((h) => !h.maintenance_enabled);
  const hostV = host ?? usable[0]?.uuid ?? '';
  const valid = /^[A-Za-z0-9_]{1,48}$/.test(name);
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Create database"
      icon="layers"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!valid || !hostV}
            onClick={async () => {
              setBusy(true);
              try {
                await unwrap(
                  api.POST('/api/client/servers/{server}/databases', {
                    params: P(id),
                    body: { database_host_uuid: hostV, name },
                  }),
                );
                toast({ title: 'Database created', tone: 'ok' });
                setName('');
                onClose();
                void onDone();
              } catch (e) {
                fail('Couldn’t create the database')(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Create database
          </Button>
        </>
      }
    >
      <Field
        label="Name"
        hint="Letters, numbers and _ only. The panel adds a server prefix."
        error={name && !valid ? 'Use letters, numbers and _ only.' : undefined}
      >
        {({ id: fid, describedBy }) => (
          <Input
            id={fid}
            aria-describedby={describedBy}
            mono
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="luckperms"
          />
        )}
      </Field>
      <Field
        label="Host"
        hint={usable.length ? undefined : 'No database host is open for new databases. Ask your admin.'}
      >
        {() => (
          <Select
            label="Host"
            value={hostV}
            onChange={setHost}
            width="100%"
            options={usable.map((h) => ({
              value: h.uuid,
              label: `${h.name} · ${h.host}:${h.port}`,
              aside: DB_LABEL[h.type as Db['type']] ?? h.type,
            }))}
          />
        )}
      </Field>
    </RichDialog>
  );
}

/* ---------------- Network & firewall ---------------- */

interface Alloc {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
  notes?: string | null;
  is_primary: boolean;
}
export interface FwRule {
  action: 'allow' | 'deny';
  protocols?: ('tcp' | 'udp')[];
  sources?: string[];
  ports?: number[] | null;
  source_file?: string | null;
}

export function useAllocations(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'allocations'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/allocations', {
          params: { ...P(s.uuid_short), query: PAGE } as never,
        }),
      ).then((d) => (d as unknown as { allocations: { data: Alloc[] } }).allocations.data),
    enabled: can(s, 'allocations.read'),
    retry: false,
  });
}

export function useFirewall(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'firewall'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/firewall', { params: P(s.uuid_short) }),
      ) as unknown as Promise<{
        supported?: boolean | null;
        allocation_ports: number[];
        rules: FwRule[];
      }>,
    enabled: can(s, 'firewall.read'),
    retry: false,
  });
}

export function ruleText(r: FwRule) {
  const who = r.sources?.length ? r.sources.join(', ') : 'Anyone';
  const ports = r.ports?.length ? r.ports.join(', ') : 'all ports';
  const proto =
    r.protocols?.length && r.protocols.length < 2 ? ` ${(r.protocols[0] ?? '').toUpperCase()}` : '';
  return `${who} → ${ports}${r.ports?.length ? proto : ''}`;
}

export function Network({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const allocs = useAllocations(s);
  const fw = useFirewall(s);
  const [notes, setNotes] = useState<Alloc | null>(null);
  const [rule, setRule] = useState<{ i: number | null; r: FwRule } | null>(null);
  // rule notes: extension v1.2 (null = not installed; the column then shows the rule's source file as before)
  const fwNotes = useFirewallNotes(id, can(s, 'firewall.read') && !!fw.data && fw.data.supported !== false);
  const notesOn = !!fwNotes.data;
  const noteOf = (i: number) => fwNotes.data?.rules.find((x) => x.index === i)?.note ?? null;
  const [ruleNote, setRuleNote] = useState<number | null>(null);
  const saveRuleNote = async (i: number, v: string) => {
    try {
      const r = await putFirewallNote(id, i, v);
      qc.setQueryData(firewallNotesKey(id), r);
      toast({ title: v ? 'Note saved' : 'Note removed', tone: 'ok' });
    } catch (e) {
      fail('Couldn’t save the note')(e);
    }
  };
  const limit = s.feature_limits.allocations;
  const n = allocs.data?.length ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id] });
  const addr = (a: Alloc) => `${a.ip_alias || a.ip}:${a.port}`;
  const patchAlloc = async (a: Alloc, body: { primary?: boolean; notes?: string | null }, ok: string) => {
    try {
      await unwrap(
        api.PATCH('/api/client/servers/{server}/allocations/{allocation}', {
          params: { path: { server: id, allocation: a.uuid } },
          body: body as never,
        }),
      );
      toast({ title: ok, tone: 'ok' });
      await refresh();
    } catch (e) {
      fail('That didn’t work')(e);
    }
  };
  const putRules = async (rules: FwRule[], ok: string) => {
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/firewall', { params: P(id), body: { rules } as never }),
      );
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['server', id, 'firewall'] });
      await qc.invalidateQueries({ queryKey: firewallNotesKey(id) });
    } catch (e) {
      fail('Couldn’t save the firewall')(e);
    }
  };
  const rules = fw.data?.rules ?? [];
  const canEdit = can(s, 'allocations.update');
  const canFw = can(s, 'firewall.update');
  const allocMenu = (a: Alloc): MenuEntry[] => [
    { label: 'Copy address', icon: 'copy', onSelect: () => void copy(addr(a), 'Address') },
    ...(canEdit
      ? [
          { label: 'Edit note…', icon: 'edit', onSelect: () => setNotes(a) } as MenuEntry,
          ...(a.is_primary
            ? []
            : [
                {
                  label: 'Make primary',
                  icon: 'star',
                  onSelect: () => void patchAlloc(a, { primary: true }, 'Primary port changed'),
                } as MenuEntry,
              ]),
        ]
      : []),
    ...(can(s, 'allocations.delete') && !a.is_primary
      ? [
          { kind: 'separator' } as MenuEntry,
          {
            label: 'Remove port',
            icon: 'trash',
            danger: true,
            onSelect: async () => {
              try {
                await unwrap(
                  api.DELETE('/api/client/servers/{server}/allocations/{allocation}', {
                    params: { path: { server: id, allocation: a.uuid } },
                  }),
                );
                toast({ title: 'Port removed', tone: 'ok' });
                await refresh();
              } catch (e) {
                fail('Couldn’t remove the port')(e);
              }
            },
          } as MenuEntry,
        ]
      : []),
  ];
  const ruleMenu = (i: number): MenuEntry[] => [
    { label: 'Edit…', icon: 'edit', onSelect: () => setRule({ i, r: rules[i] as FwRule }) },
    ...(notesOn
      ? [
          {
            label: noteOf(i) ? 'Edit note…' : 'Add a note…',
            icon: 'file',
            onSelect: () => setRuleNote(i),
          } as MenuEntry,
        ]
      : []),
    ...(i > 0
      ? [
          {
            label: 'Move up',
            icon: 'up',
            onSelect: () => void putRules(swap(rules, i, i - 1), 'Rule moved'),
          } as MenuEntry,
        ]
      : []),
    ...(i < rules.length - 1
      ? [
          {
            label: 'Move down',
            icon: 'chev',
            onSelect: () => void putRules(swap(rules, i, i + 1), 'Rule moved'),
          } as MenuEntry,
        ]
      : []),
    { kind: 'separator' },
    {
      label: 'Delete rule',
      icon: 'trash',
      danger: true,
      onSelect: () =>
        void putRules(
          rules.filter((_, j) => j !== i),
          'Rule deleted',
        ),
    },
  ];
  return (
    <Section
      id="network"
      title="Network & firewall"
      sub="Addresses players and tools use to reach this server."
      action={
        can(s, 'allocations.create') && limit > n ? (
          <Button
            variant="outline"
            size="sm"
            icon="plus"
            onClick={async () => {
              try {
                const r = await unwrap(
                  api.POST('/api/client/servers/{server}/allocations', { params: P(id) }),
                );
                toast({
                  title: 'Port added',
                  description: `${r.allocation.ip_alias || r.allocation.ip}:${r.allocation.port}`,
                  tone: 'ok',
                });
                await refresh();
              } catch (e) {
                fail('Couldn’t add a port')(e);
              }
            }}
          >
            Add port
          </Button>
        ) : undefined
      }
    >
      <div className="sst-al">
        {(allocs.data ?? []).map((a) => (
          <div key={a.uuid}>
            <code className="mono">{addr(a)}</code>
            <span>{a.is_primary ? <Chip>Primary</Chip> : <span className="mute">—</span>}</span>
            <span className="mute">{a.notes || (a.is_primary ? 'Game' : '')}</span>
            {a.is_primary && !canEdit ? (
              <IconButton icon="copy" label="Copy address" onClick={() => void copy(addr(a), 'Address')} />
            ) : (
              <Menu
                trigger={<IconButton icon="dots" label={`Actions for port ${a.port}`} />}
                items={allocMenu(a)}
              />
            )}
          </div>
        ))}
      </div>
      {fw.data && fw.data.supported !== false ? (
        <>
          <div className="sst-sub">Firewall · rules run top to bottom</div>
          {rules.length ? (
            <div className="sst-fw">
              {rules.map((r, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rules have no id; order is their identity
                <div key={i}>
                  <span className="cn-st">
                    <Dot tone={r.action === 'allow' ? 'running' : 'error'} />
                    {r.action === 'allow' ? 'Allow' : 'Block'}
                  </span>
                  <code className="mono">{ruleText(r)}</code>
                  <span className="mute">{(notesOn ? noteOf(i) : null) ?? r.source_file ?? ''}</span>
                  {canFw ? (
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for rule ${i + 1}`} />}
                      items={ruleMenu(i)}
                    />
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          ) : null}
          {canFw ? (
            <Row label="Add a rule" hint="Block an address, or open a port to some addresses only.">
              <Button
                variant="outline"
                size="sm"
                icon="plus"
                onClick={() =>
                  setRule({
                    i: null,
                    r: { action: 'deny', protocols: ['tcp', 'udp'], sources: [], ports: null },
                  })
                }
              >
                Add rule
              </Button>
            </Row>
          ) : null}
        </>
      ) : null}
      <NoteDialog
        open={!!notes}
        title={`Note for port ${notes?.port ?? ''}`}
        hint="What uses this port, for example Dynmap or Query."
        initial={notes?.notes ?? ''}
        onClose={() => setNotes(null)}
        onSave={(v) => {
          const a = notes;
          setNotes(null);
          if (a) void patchAlloc(a, { notes: v || null }, 'Note saved');
        }}
      />
      <NoteDialog
        open={ruleNote !== null}
        title={`Note for rule ${(ruleNote ?? 0) + 1}`}
        hint="Why the rule is there, for example “Bot attack 9 Nov”."
        initial={ruleNote !== null ? (noteOf(ruleNote) ?? '') : ''}
        onClose={() => setRuleNote(null)}
        onSave={(v) => {
          const i = ruleNote;
          setRuleNote(null);
          if (i !== null) void saveRuleNote(i, v);
        }}
      />
      <RuleDialog
        value={rule}
        ports={fw.data?.allocation_ports ?? []}
        onClose={() => setRule(null)}
        onSave={(i, r) => {
          setRule(null);
          void putRules(
            i === null ? [...rules, r] : rules.map((x, j) => (j === i ? r : x)),
            i === null ? 'Rule added' : 'Rule saved',
          );
        }}
      />
    </Section>
  );
}

function swap<T>(a: T[], i: number, j: number) {
  const b = [...a];
  const x = b[i] as T;
  b[i] = b[j] as T;
  b[j] = x;
  return b;
}

function NoteDialog({
  open,
  title,
  hint,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  hint: string;
  initial: string;
  onClose: () => void;
  onSave: (v: string) => void;
}) {
  const [v, setV] = useState<string | null>(null);
  const val = v ?? initial;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setV(null);
          onClose();
        }
      }}
      title={title}
      icon="edit"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setV(null);
              onSave(val.trim());
            }}
          >
            Save note
          </Button>
        </>
      }
    >
      <Field label="Note" hint={hint}>
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={val}
            maxLength={255}
            onChange={(e) => setV(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}

function RuleDialog({
  value,
  ports,
  onClose,
  onSave,
}: {
  value: { i: number | null; r: FwRule } | null;
  ports: number[];
  onClose: () => void;
  onSave: (i: number | null, r: FwRule) => void;
}) {
  const [draft, setDraft] = useState<{
    action: string;
    sources: string;
    ports: string;
    proto: string;
  } | null>(null);
  const r = value?.r;
  const d = draft ?? {
    action: (r?.action ?? 'deny') as string,
    sources: r?.sources?.join(', ') ?? '',
    ports: r?.ports?.join(', ') ?? '',
    proto: r?.protocols?.length === 1 ? (r.protocols[0] ?? 'both') : 'both',
  };
  const set = (k: keyof typeof d, v: string) => setDraft({ ...d, [k]: v });
  const sources = d.sources.split(/[\s,]+/).filter(Boolean);
  const portList = d.ports
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const badSrc = sources.find((x) => !/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(x));
  const badPort = portList.find((p) => !Number.isInteger(p) || p < 1 || p > 65535);
  const close = () => {
    setDraft(null);
    onClose();
  };
  return (
    <RichDialog
      open={!!value}
      onOpenChange={(o) => !o && close()}
      title={value?.i === null ? 'Add firewall rule' : 'Edit firewall rule'}
      icon="shield"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!!badSrc || badPort !== undefined}
            onClick={() => {
              if (!value) return;
              setDraft(null);
              onSave(value.i, {
                action: d.action as FwRule['action'],
                protocols: d.proto === 'both' ? ['tcp', 'udp'] : [d.proto as 'tcp'],
                sources,
                ports: portList.length ? portList : null,
              });
            }}
          >
            {value?.i === null ? 'Add rule' : 'Save rule'}
          </Button>
        </>
      }
    >
      <Field label="Action">
        {() => (
          <ToggleGroup
            label="Action"
            outline
            value={d.action}
            onChange={(v) => set('action', v)}
            options={[
              { value: 'allow', label: 'Allow' },
              { value: 'deny', label: 'Block' },
            ]}
          />
        )}
      </Field>
      <Field
        label="From"
        hint="IP addresses or ranges like 203.0.113.0/24, comma separated. Empty means anyone."
        error={badSrc ? `${badSrc} isn’t an address or range.` : undefined}
      >
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            mono
            value={d.sources}
            onChange={(e) => set('sources', e.target.value)}
            placeholder="203.0.113.0/24"
          />
        )}
      </Field>
      <Field
        label="Ports"
        hint={
          ports.length
            ? `This server’s ports: ${ports.join(', ')}. Empty means all of them.`
            : 'Empty means all ports.'
        }
        error={badPort !== undefined ? 'Ports are numbers from 1 to 65535.' : undefined}
      >
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            mono
            value={d.ports}
            onChange={(e) => set('ports', e.target.value)}
            placeholder={String(ports[0] ?? 25565)}
          />
        )}
      </Field>
      <Field label="Protocol">
        {() => (
          <ToggleGroup
            label="Protocol"
            outline
            value={d.proto}
            onChange={(v) => set('proto', v)}
            options={[
              { value: 'both', label: 'TCP + UDP' },
              { value: 'tcp', label: 'TCP' },
              { value: 'udp', label: 'UDP' },
            ]}
          />
        )}
      </Field>
    </RichDialog>
  );
}

/* ---------------- Mounts and devices ---------------- */
// The client lists return what this server MAY attach: user-mountable mounts (user-attachable devices) that both its
// node and its egg allow. `created` is set only when it is attached to this server [Verified: calagopus-panel
// shared/src/models/server_mount.rs mountable_by_server_with_pagination (LEFT JOIN server_mounts); server_device.rs
// ApiServerDevice]. Attach: POST {mount_uuid|device_uuid} (mounts.attach / devices.attach); detach: DELETE
// …/{mount|device} (….detach) [Verified: openapi 1.2.9; backend client/servers/_server_/{mounts,devices}].
// Mounts or devices an admin attached that users may not attach themselves don't appear here (core lists only the
// user-attachable ones); they show in Admin › server › Mounts & devices.

export type AttachKind = 'mounts' | 'devices';

export interface Attachable {
  uuid: string;
  name: string;
  description?: string | null;
  target: string;
  /** mounts */
  read_only?: boolean;
  /** devices: cgroup permissions, r/w/m */
  permissions?: string;
  created?: string | null;
}

const ATTACH = {
  mounts: { one: 'mount', idKey: 'mount_uuid', title: 'Mounts' },
  devices: { one: 'device', idKey: 'device_uuid', title: 'Devices' },
} as const;

export function useAttachables(s: ApiServer, kind: AttachKind) {
  return useQuery({
    queryKey: ['server', s.uuid_short, kind],
    queryFn: () =>
      unwrap(
        api.GET(`/api/client/servers/{server}/${kind}` as '/api/client/servers/{server}/mounts', {
          params: { ...P(s.uuid_short), query: PAGE } as never,
        }),
      ).then((d) => (d as unknown as Record<AttachKind, { data: Attachable[] }>)[kind].data),
    enabled: can(s, `${kind}.read`),
    retry: false,
  });
}

/** Kept for SettingsPage: the mounts list. */
export const useMounts = (s: ApiServer) => useAttachables(s, 'mounts');

export function Attachables({ s, kind }: { s: ApiServer; kind: AttachKind }) {
  const qc = useQueryClient();
  const m = useAttachables(s, kind);
  const { one, idKey, title } = ATTACH[kind];
  const [busy, setBusy] = useState<string | null>(null);
  const mayAttach = can(s, `${kind}.attach`);
  const mayDetach = can(s, `${kind}.detach`);
  const toggle = async (x: Attachable, on: boolean) => {
    setBusy(x.uuid);
    try {
      if (on)
        await unwrap(
          api.POST(`/api/client/servers/{server}/${kind}` as '/api/client/servers/{server}/mounts', {
            params: P(s.uuid_short),
            body: { [idKey]: x.uuid } as never,
          }),
        );
      else
        await unwrap(
          api.DELETE(
            `/api/client/servers/{server}/${kind}/{${one}}` as '/api/client/servers/{server}/mounts/{mount}',
            { params: { path: { server: s.uuid_short, [one]: x.uuid } } as never },
          ),
        );
      toast({
        title: on ? `${x.name} attached` : `${x.name} detached`,
        description: 'Restart the server for it to take effect.',
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: ['server', s.uuid_short, kind] });
    } catch (e) {
      fail(on ? `Couldn’t attach ${x.name}` : `Couldn’t detach ${x.name}`)(e);
    } finally {
      setBusy(null);
    }
  };
  const sub =
    kind === 'mounts'
      ? 'Folders on the node that this server can use, like a maps library. Turn one on, then restart.'
      : 'Hardware on the node that this server can use, like a GPU. Turn one on, then restart.';
  return (
    <Section id={kind} title={title} sub={sub}>
      {m.data?.length ? (
        <div className="sst-al">
          {m.data.map((x) => {
            const on = !!x.created;
            return (
              <div key={x.uuid}>
                <code className="mono">{x.target}</code>
                <span>
                  <Chip>
                    {kind === 'mounts'
                      ? x.read_only
                        ? 'Read only'
                        : 'Read & write'
                      : (x.permissions ?? 'rwm').toUpperCase()}
                  </Chip>
                </span>
                <span className="mute">{x.description || x.name}</span>
                <span>
                  <Switch
                    label={`Attach ${one} ${x.name}`}
                    checked={on}
                    disabled={busy === x.uuid || (on ? !mayDetach : !mayAttach)}
                    onChange={(next) => void toggle(x, next)}
                  />
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <Row label={`No ${kind}`} hint={`An admin can allow ${kind} for this server’s node and egg.`}>
          <span />
        </Row>
      )}
    </Section>
  );
}

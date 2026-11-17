// Admin › Create server (design system AdminCreateServer, dialog template D2): a six-step stepper (`.wzst`) — Start
// from, Owner, Placement, Software, Limits, Review — that ends in install progress rows and a link to the server.
// On the H0rizon egg the Software step is the SoftwarePicker on MCJars, or a marketplace preset (owner, 2026-11-17);
// the image follows the version's Java and the raw image/startup/variables sit under Advanced. Once the server's own
// install finishes, the progress dialog installs the first instance from MCJars and applies the preset.
// Core routes only [Verified: openapi 1.2.9]: GET /api/admin/nests, /nests/{nest}/eggs, /nests/{nest}/eggs/{egg}
// (startup_commands, docker_images), /eggs/{egg}/variables (default_value), /api/admin/users?search,
// /api/admin/nodes/{node}/allocations/available, POST /api/admin/servers.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminNode, AdminUser } from '@h0/core/api/types';
import { freeSlug, javaOfImage } from '@h0/core/instances';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { fetchBuilds, fetchVersions } from '@h0/core/mcjars';
import { Button, Icon, Input, RichDialog, Select, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { applyPreset, installFromMcjars } from '@/features/instances/api';
import { useMcTypes } from '@/features/instances/mcjarsQueries';
import { SoftwarePicker } from '@/features/settings/SoftwarePicker';
import { adminKey, all, type NodeLive, useNodesLive } from './api';

const STEPS = ['Start', 'Owner', 'Placement', 'Software', 'Limits', 'Review'] as const;
const H0_EGG = /h0rizon/i;

interface Egg {
  uuid: string;
  name: string;
  description?: string | null;
  nest: { uuid: string; name: string };
}
interface EggDetail {
  startup_commands: Record<string, string>;
  docker_images: Record<string, string>;
}
interface EggVar {
  env_variable: string;
  name: string;
  description?: string | null;
  default_value?: string | null;
  is_secret: boolean;
}
interface Alloc {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
}

function useEggs(enabled: boolean) {
  return useQuery({
    queryKey: [...adminKey.eggs, 'full'],
    enabled,
    queryFn: async (): Promise<Egg[]> => {
      const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
      const lists = await Promise.all(
        nests.map((n) =>
          all<{ uuid: string; name: string; description?: string | null }>(
            `/api/admin/nests/${n.uuid}/eggs`,
            'eggs',
          )
            .then((es) => es.map((e) => ({ ...e, nest: n })))
            .catch(() => []),
        ),
      );
      // the H0rizon multi-instance egg is suggested first (README)
      return lists.flat().sort((a, b) => Number(H0_EGG.test(b.name)) - Number(H0_EGG.test(a.name)));
    },
    staleTime: 600_000,
  });
}

const gib = (b: number) => `${Math.max(0, Math.round(b / 1024 ** 3))} GB free`;
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');
const addr = (a: Alloc) => `${a.ip_alias || a.ip}:${a.port}`;

export function CreateServerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [egg, setEgg] = useState<Egg | null>(null);
  const [name, setName] = useState('');
  const [owner, setOwner] = useState<AdminUser | null>(null);
  const [userQ, setUserQ] = useState('');
  const [location, setLocation] = useState('');
  const [node, setNode] = useState<AdminNode | null>(null);
  const [primary, setPrimary] = useState('');
  const [extra, setExtra] = useState<string[]>([]);
  const [image, setImage] = useState('');
  const [startup, setStartup] = useState('');
  const [vars, setVars] = useState<Record<string, string>>({});
  const [limits, setLimits] = useState({ memory: 4096, disk: 20480, cpu: 200, swap: 0 });
  const [features, setFeatures] = useState({ allocations: 1, databases: 0, backups: 3, schedules: 5 });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [first, setFirst] = useState<FirstSetup | null>(null);
  const [preset, setPreset] = useState<PresetCard | null>(null);
  const isH0 = !!egg && H0_EGG.test(egg.name);
  const mc = useMcTypes(open && isH0);
  const presets = useQuery({
    queryKey: ['market', 'presets', 'create-server'],
    queryFn: () => listPresets({ sort: 'popular' }),
    enabled: open && isH0 && step === 4,
    staleTime: 60_000,
    retry: false,
  });

  const eggs = useEggs(open);
  const users = useQuery({
    queryKey: ['admin', 'users', 'search', userQ],
    enabled: open && step === 2,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/users', {
          params: { query: { page: 1, search: userQ || undefined, per_page: 8 } },
        }),
      ).then((d) => d.users.data as AdminUser[]),
    placeholderData: (p) => p,
  });
  const nodes = useNodesLive();
  const locations = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of nodes.data ?? []) m.set(n.node.location.uuid, n.node.location.name);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [nodes.data]);
  const loc = location || locations[0]?.value || '';
  const here = (nodes.data ?? []).filter((n) => n.node.location.uuid === loc);
  const allocs = useQuery({
    queryKey: ['admin', 'node', node?.uuid, 'allocations', 'available'],
    enabled: open && !!node,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/allocations/available', {
          params: { path: { node: node?.uuid ?? '' }, query: { page: 1, per_page: 100 } },
        }),
      ).then((d) => d.allocations.data as Alloc[]),
  });
  const detail = useQuery({
    queryKey: ['admin', 'egg', egg?.uuid],
    enabled: open && !!egg,
    queryFn: async () => {
      const p = { params: { path: { nest: egg?.nest.uuid ?? '', egg: egg?.uuid ?? '' } } } as never;
      const [d, v] = await Promise.all([
        unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}', p)),
        unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}/variables', p)),
      ]);
      return {
        egg: (d as { egg: EggDetail }).egg,
        vars: (v as { variables: EggVar[] }).variables,
      };
    },
  });
  // a node's first free address is preselected (the preview's Placement step)
  useEffect(() => {
    if (!primary && allocs.data?.[0]) setPrimary(allocs.data[0].uuid);
  }, [allocs.data, primary]);
  // new egg → its first image and startup command, and its variables' defaults
  useEffect(() => {
    const d = detail.data;
    if (!d) return;
    setImage(Object.values(d.egg.docker_images)[0] ?? '');
    setStartup(Object.values(d.egg.startup_commands)[0] ?? '');
    setVars(Object.fromEntries(d.vars.map((v) => [v.env_variable, v.default_value ?? ''])));
  }, [detail.data]);

  const reset = () => {
    setStep(1);
    setEgg(null);
    setName('');
    setOwner(null);
    setNode(null);
    setPrimary('');
    setExtra([]);
    setCreated(null);
    setFirst(null);
    setPreset(null);
  };
  const images = Object.values(detail.data?.egg.docker_images ?? {});
  // the egg's image for a Java version (names differ per egg: compare the number)
  const imageFor = (java: number | null) => {
    if (!java) return null;
    const j = java === 16 ? 17 : java;
    return images.find((i) => javaOfImage(i) === j) ?? null;
  };
  const pickFirst = (f: FirstSetup | null) => {
    setFirst(f);
    const img = imageFor(f?.java ?? null);
    if (img) setImage(img);
  };
  const ok = [
    !!egg && name.trim().length > 0,
    !!owner,
    !!node && !!primary,
    !!image && !!startup.trim(),
    limits.memory > 0 && limits.disk > 0,
    true,
  ][step - 1];

  const create = async () => {
    if (!egg || !owner || !node) return;
    setBusy(true);
    try {
      const r = await unwrap(
        api.POST('/api/admin/servers', {
          body: {
            node_uuid: node.uuid,
            owner_uuid: owner.uuid,
            egg_uuid: egg.uuid,
            allocation_uuid: primary,
            allocation_uuids: extra.filter(Boolean),
            start_on_completion: false,
            skip_installer: false,
            name: name.trim(),
            limits: { ...limits, memory_overhead: 0 },
            pinned_cpus: [],
            startup: startup.trim(),
            image,
            hugepages_passthrough_enabled: false,
            kvm_passthrough_enabled: false,
            feature_limits: { ...features, allocations: Math.max(features.allocations, 1 + extra.length) },
            variables: Object.entries(vars).map(([env_variable, value]) => ({ env_variable, value })),
          } as never,
        }),
      );
      const s = (r as { server: { uuid: string; name: string } }).server;
      setCreated({
        uuid: s.uuid,
        name: s.name,
        first: isH0 ? first : null,
        preset: isH0 ? preset : null,
        image,
        images,
      });
      await qc.invalidateQueries({ queryKey: adminKey.servers });
    } catch (e) {
      toast({ title: 'Couldn’t create the server', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const close = (o: boolean) => {
    if (!o) reset();
    onOpenChange(o);
  };
  if (created) return <Progress open={open} server={created} onClose={() => close(false)} />;

  const metaBits = [
    owner ? `Owner · ${owner.username}` : null,
    egg ? `Start from · ${egg.name}` : null,
  ].filter(Boolean);
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="lg"
      icon="plus"
      iconTone="acc"
      title="Create server"
      description={SUBTITLE[step - 1]}
      meta={metaBits.length ? metaBits.map((m) => <span key={m}>{m}</span>) : undefined}
      tabs={
        <div className="wzst steps">
          {STEPS.map((l, k) => (
            <div
              key={l}
              className={step === k + 1 ? 'stp on' : step > k + 1 ? 'stp done' : 'stp'}
              aria-current={step === k + 1 ? 'step' : undefined}
            >
              <b>{step > k + 1 ? <Icon name="check" size={12} /> : k + 1}</b>
              {l}
            </div>
          ))}
        </div>
      }
      footerStart={<span className="hint">Step {step} of 6</span>}
      footer={
        <>
          <Button variant="outline" onClick={() => (step === 1 ? close(false) : setStep(step - 1))}>
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step < 6 ? (
            <Button variant="primary" disabled={!ok} onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          ) : (
            <Button variant="primary" busy={busy} onClick={() => void create()}>
              Create server
            </Button>
          )}
        </>
      }
    >
      {step === 1 ? (
        <>
          <Fl label="Name" htmlFor="cs-name">
            <Input
              id="cs-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="survival"
            />
          </Fl>
          <Fl label="Start from">
            <div className="lst" role="radiogroup" aria-label="Start from">
              {(eggs.data ?? []).map((e, i) => (
                <PickRow
                  key={e.uuid}
                  icon={H0_EGG.test(e.name) ? 'layers' : 'box'}
                  title={e.name}
                  sub={
                    H0_EGG.test(e.name)
                      ? `${e.nest.name} · suggested: several instances on one server`
                      : e.nest.name
                  }
                  checked={egg?.uuid === e.uuid}
                  first={i === 0 && !egg}
                  onPick={() => setEgg(e)}
                />
              ))}
              {eggs.isLoading ? <span className="hint">Loading eggs…</span> : null}
            </div>
          </Fl>
        </>
      ) : step === 2 ? (
        <Fl label="Owner" htmlFor="cs-owner">
          <Input
            id="cs-owner"
            placeholder="Find by username or email"
            value={userQ}
            onChange={(e) => setUserQ(e.target.value)}
          />
          <div className="lst" role="radiogroup" aria-label="Owner">
            {(users.data ?? []).map((u, i) => (
              <PickRow
                key={u.uuid}
                avatar={u.username.slice(0, 2).toUpperCase()}
                title={u.username}
                sub={u.email}
                checked={owner?.uuid === u.uuid}
                first={i === 0 && !owner}
                onPick={() => setOwner(u)}
              />
            ))}
            {users.data && !users.data.length ? <span className="hint">Nobody matches.</span> : null}
          </div>
        </Fl>
      ) : step === 3 ? (
        <>
          {locations.length > 1 ? (
            <Fl label="Location">
              <div className="tg ol" role="radiogroup" aria-label="Location">
                {locations.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    role="radio"
                    aria-checked={loc === l.value}
                    onClick={() => {
                      setLocation(l.value);
                      setNode(null);
                      setPrimary('');
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </Fl>
          ) : null}
          <Fl label="Node">
            <div className="lst" role="radiogroup" aria-label="Node">
              {here.map((n, i) => (
                <NodeRow
                  key={n.node.uuid}
                  n={n}
                  checked={node?.uuid === n.node.uuid}
                  first={i === 0 && !node}
                  onPick={() => {
                    setNode(n.node);
                    setPrimary('');
                    setExtra([]);
                  }}
                />
              ))}
            </div>
          </Fl>
          {node ? (
            <Fl label="Primary allocation">
              <Select
                label="Primary allocation"
                value={primary}
                onChange={setPrimary}
                placeholder={
                  allocs.isLoading
                    ? 'Loading…'
                    : allocs.data?.length
                      ? 'Choose an address'
                      : 'No free addresses'
                }
                options={(allocs.data ?? []).map((a) => ({ value: a.uuid, label: addr(a) }))}
              />
              {extra.map((x, i) => (
                <Select
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity until picked
                  key={i}
                  label={`Extra allocation ${i + 1}`}
                  value={x}
                  onChange={(v) => setExtra(extra.map((e, j) => (j === i ? v : e)))}
                  options={(allocs.data ?? [])
                    .filter((a) => a.uuid !== primary && (a.uuid === x || !extra.includes(a.uuid)))
                    .map((a) => ({ value: a.uuid, label: addr(a) }))}
                />
              ))}
              <Button
                variant="ghost"
                size="sm"
                icon="plus"
                style={{ alignSelf: 'flex-start' }}
                disabled={!primary || (allocs.data?.length ?? 0) <= 1 + extra.length}
                onClick={() => setExtra([...extra, ''])}
              >
                Extra allocation
              </Button>
            </Fl>
          ) : null}
        </>
      ) : step === 4 ? (
        <>
          {isH0 ? (
            <>
              <Fl
                label="Software"
                hint="Installed as the server’s first instance once the server is set up. The owner can add more later."
              >
                <SoftwarePicker
                  now={{ software: '', version: '' }}
                  worlds={null}
                  allowed={() => true}
                  allowSnapshots={false}
                  fresh
                  triggerLabel={
                    first
                      ? `${first.name} ${first.version}${first.buildName ? ` · ${first.buildName}` : ''}`
                      : 'Choose software…'
                  }
                  doneHint=""
                  onApply={(c) => {
                    setPreset(null);
                    pickFirst({
                      type: c.type.id,
                      slug: c.type.slug,
                      name: c.type.name,
                      version: c.version.id,
                      java: c.version.java,
                      build: c.build.id,
                      buildName: c.build.name,
                    });
                  }}
                />
              </Fl>
              <Fl label="Or start from a preset">
                <div className="lst" role="radiogroup" aria-label="Preset">
                  {(presets.data?.presets ?? [])
                    .filter((p) => p.kind === 'preset')
                    .slice(0, 6)
                    .map((p) => {
                      const t = mc.data?.find((x) => x.slug === p.software);
                      return (
                        <PickRow
                          key={p.id}
                          icon="layers"
                          title={p.name}
                          sub={`${t?.name ?? p.software} ${p.version} · by ${p.publisher.name}`}
                          checked={preset?.id === p.id}
                          disabled={!t}
                          onPick={() => {
                            if (!t) return;
                            setPreset(p);
                            pickFirst({
                              type: t.id,
                              slug: t.slug,
                              name: t.name,
                              version: p.version,
                              java: null,
                              build: null,
                              buildName: null,
                            });
                          }}
                        />
                      );
                    })}
                  {presets.isPending ? <span className="hint">Loading presets…</span> : null}
                  {presets.data && !presets.data.presets.length ? (
                    <span className="hint">No presets published yet.</span>
                  ) : null}
                </div>
              </Fl>
            </>
          ) : null}
          <details className="h0-adv" open={!isH0}>
            <summary>
              {isH0 ? 'Advanced: image, startup command and egg settings' : 'Image, startup and settings'}
            </summary>
            <Fl label="Image">
              <Select
                label="Image"
                value={image}
                onChange={setImage}
                options={Object.entries(detail.data?.egg.docker_images ?? {}).map(([label, value]) => ({
                  value,
                  label,
                  aside: value.split('/').pop(),
                }))}
              />
            </Fl>
            <Fl label="Startup command" htmlFor="cs-startup">
              <Input id="cs-startup" mono value={startup} onChange={(e) => setStartup(e.target.value)} />
            </Fl>
            {(detail.data?.vars ?? []).map((v) => (
              <Fl
                key={v.env_variable}
                label={v.name}
                htmlFor={`cs-v-${v.env_variable}`}
                hint={v.description ?? undefined}
              >
                <Input
                  id={`cs-v-${v.env_variable}`}
                  mono
                  type={v.is_secret ? 'password' : 'text'}
                  autoComplete="off"
                  value={vars[v.env_variable] ?? ''}
                  onChange={(e) => setVars({ ...vars, [v.env_variable]: e.target.value })}
                />
              </Fl>
            ))}
          </details>
        </>
      ) : step === 5 ? (
        <div className="cs-grid">
          <Num
            label="Memory"
            unit="MB"
            value={limits.memory}
            onChange={(memory) => setLimits({ ...limits, memory })}
          />
          <Num
            label="Disk"
            unit="MB"
            value={limits.disk}
            onChange={(disk) => setLimits({ ...limits, disk })}
          />
          <Num
            label="CPU"
            unit="%"
            value={limits.cpu}
            onChange={(cpu) => setLimits({ ...limits, cpu })}
            hint="100 % is one thread; 0 is no limit."
          />
          <Num
            label="Swap"
            unit="MB"
            value={limits.swap}
            onChange={(swap) => setLimits({ ...limits, swap })}
          />
          <Num
            label="Backups"
            value={features.backups}
            onChange={(backups) => setFeatures({ ...features, backups })}
          />
          <Num
            label="Databases"
            value={features.databases}
            onChange={(databases) => setFeatures({ ...features, databases })}
          />
          <Num
            label="Schedules"
            value={features.schedules}
            onChange={(schedules) => setFeatures({ ...features, schedules })}
          />
          <Num
            label="Addresses"
            value={Math.max(features.allocations, 1 + extra.length)}
            onChange={(allocations) => setFeatures({ ...features, allocations })}
          />
        </div>
      ) : (
        <div className="kvl">
          <Kv k="Name and egg" v={`${name} · ${egg?.name}`} onEdit={() => setStep(1)} />
          <Kv k="Owner" v={owner ? `${owner.username} · ${owner.email}` : ''} onEdit={() => setStep(2)} />
          <Kv
            k="Placement"
            v={`${node?.name} · ${[primary, ...extra]
              .map((u) => allocs.data?.find((a) => a.uuid === u))
              .filter((a): a is Alloc => !!a)
              .map(addr)
              .join(', ')}`}
            onEdit={() => setStep(3)}
          />
          <Kv
            k="Software"
            v={[
              preset ? `${preset.name} (preset)` : null,
              first ? `${first.name} ${first.version}` : null,
              image.split('/').pop() ?? image,
            ]
              .filter(Boolean)
              .join(' · ')}
            onEdit={() => setStep(4)}
          />
          <Kv
            k="Limits"
            v={`${limits.memory} MB memory · ${limits.disk} MB disk · ${limits.cpu || 'no'} % CPU · ${features.backups} backups`}
            onEdit={() => setStep(5)}
          />
          <p className="hint" style={{ margin: 0 }}>
            The install starts right away; the server stays stopped until its owner starts it.
          </p>
        </div>
      )}
    </RichDialog>
  );
}

const SUBTITLE = [
  'Give it a name and choose what it runs.',
  'Who owns it. They can invite others later.',
  'Choose where it runs. Nodes in maintenance can’t take new servers.',
  'What it runs. The details are under Advanced.',
  'How much of the node it may use.',
  'Check everything, then create it.',
];

function Fl({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="fl">
      {htmlFor ? (
        <label htmlFor={htmlFor}>{label}</label>
      ) : (
        <span className="lbl" style={{ fontWeight: 600 }}>
          {label}
        </span>
      )}
      {children}
      {hint ? <small className="hint">{hint}</small> : null}
    </div>
  );
}

function PickRow({
  icon,
  avatar,
  title,
  sub,
  checked,
  first,
  disabled,
  children,
  onPick,
}: {
  icon?: 'layers' | 'box' | 'panel';
  avatar?: string;
  title: string;
  sub: ReactNode;
  checked: boolean;
  first?: boolean;
  disabled?: boolean;
  children?: ReactNode;
  onPick: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's pick row is a div radio (`.pick-r[role=radio]`)
    <div
      className={disabled ? 'pick-r dis' : 'pick-r'}
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={checked || first ? 0 : -1}
      onClick={() => !disabled && onPick()}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !disabled) {
          e.preventDefault();
          onPick();
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const sib = (
            e.key === 'ArrowDown'
              ? e.currentTarget.nextElementSibling
              : e.currentTarget.previousElementSibling
          ) as HTMLElement | null;
          sib?.focus();
        }
      }}
    >
      {avatar ? (
        <span className="aic" aria-hidden="true" style={{ fontSize: 12, fontWeight: 600 }}>
          {avatar}
        </span>
      ) : (
        <span className="aic">
          <Icon name={icon ?? 'box'} size={16} />
        </span>
      )}
      <div className="grow">
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      {children}
      <span className={checked ? 'rad on' : 'rad'} />
    </div>
  );
}

export function NodeRow({
  n,
  checked,
  first,
  onPick,
}: {
  n: NodeLive;
  checked: boolean;
  first: boolean;
  onPick: () => void;
}) {
  const s = n.stats;
  const off = n.node.maintenance_enabled || n.node.deployment_enabled === false || !s;
  const memV = s ? Math.round((s.memory.used / s.memory.total) * 100) : 0;
  const diskV = s ? Math.round((s.disk.used / s.disk.total) * 100) : 0;
  const servers = Object.keys(n.resources ?? {}).length;
  return (
    <PickRow
      icon="panel"
      title={n.node.name}
      sub={
        !s
          ? 'Not answering'
          : n.node.deployment_enabled === false
            ? 'Deployment off'
            : `${servers} ${servers === 1 ? 'server' : 'servers'}`
      }
      checked={checked}
      first={first && !off}
      disabled={off}
      onPick={onPick}
    >
      {n.node.maintenance_enabled ? <span className="chip">Maintenance</span> : null}
      {s ? (
        <>
          <span className="x" style={{ width: 120 }}>
            <span className={mtr(memV)} style={{ ['--v' as string]: `${memV}%` }}>
              <i />
              {gib(s.memory.total - s.memory.used)}
            </span>
          </span>
          <span className="x" style={{ width: 120 }}>
            <span className={mtr(diskV)} style={{ ['--v' as string]: `${diskV}%` }}>
              <i />
              {gib(s.disk.total - s.disk.used)}
            </span>
          </span>
        </>
      ) : null}
    </PickRow>
  );
}

function Num({
  label,
  unit,
  value,
  hint,
  onChange,
}: {
  label: string;
  unit?: string;
  value: number;
  hint?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="fl">
      <span className="lbl" style={{ fontWeight: 600 }}>
        {label}
      </span>
      <div className="ig2">
        <input
          aria-label={label}
          inputMode="numeric"
          value={String(value)}
          onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '') || 0))}
        />
        {unit ? <span>{unit}</span> : null}
      </div>
      {hint ? <small className="hint">{hint}</small> : null}
    </div>
  );
}

function Kv({ k, v, onEdit }: { k: string; v: string; onEdit: () => void }) {
  return (
    <div>
      <span className="grow">
        <small>{k}</small>
        <b>{v}</b>
      </span>
      <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${k.toLowerCase()}`}>
        Edit
      </Button>
    </div>
  );
}

/** After Create: progress rows (install started → done / failed) and a link to the server (README). */
interface FirstSetup {
  type: string;
  slug: string;
  name: string;
  version: string;
  java: number | null;
  /** a chosen MCJars build, or null for the newest */
  build: number | null;
  buildName: string | null;
}
interface Created {
  uuid: string;
  name: string;
  first: FirstSetup | null;
  preset: PresetCard | null;
  image: string;
  images: string[];
}

type SetupState = 'wait' | 'run' | 'ok' | 'bad';

/** After the server's own install: the first instance from MCJars, then the preset (both through client routes). */
function useFirstSetup(server: Created, installed: boolean) {
  const [st, setSt] = useState<{ inst: SetupState; preset: SetupState; err: string | null }>({
    inst: 'wait',
    preset: 'wait',
    err: null,
  });
  const started = useRef(false);
  useEffect(() => {
    const f = server.first;
    if (!installed || !f || started.current) return;
    started.current = true;
    void (async () => {
      setSt((x) => ({ ...x, inst: 'run' }));
      try {
        let build = f.build;
        let java = f.java;
        if (!build) {
          const vs = await fetchVersions(f.type);
          const v = vs.find((x) => x.id === f.version);
          if (!v) throw new Error(`MCJars has no ${f.name} ${f.version}.`);
          java = v.java;
          build = (await fetchBuilds(f.type, f.version))[0]?.id ?? null;
          if (!build) throw new Error(`MCJars has no build of ${f.name} ${f.version}.`);
        }
        const slug = freeSlug(server.preset?.name ?? f.name, []) || 'main';
        const name = server.preset?.name ?? `${f.name} ${f.version}`;
        await installFromMcjars(server.uuid, {
          slug,
          meta: {
            name,
            created: new Date().toISOString(),
            origin: server.preset ? `preset ${server.preset.slug}` : 'create server',
          },
          type: f.type,
          software: f.slug,
          version: f.version,
          build,
          java,
          active: false,
          makeActive: true,
          currentImage: server.image,
          images: server.images,
          canImage: true,
          start: false,
          onStep: () => undefined,
        });
        setSt((x) => ({ ...x, inst: 'ok' }));
        if (server.preset) {
          setSt((x) => ({ ...x, preset: 'run' }));
          await applyPreset(server.uuid, server.preset.slug, slug, name, () => undefined);
          setSt((x) => ({ ...x, preset: 'ok' }));
        }
      } catch (e) {
        setSt((x) => ({
          inst: x.inst === 'run' ? 'bad' : x.inst,
          preset: x.preset === 'run' ? 'bad' : x.preset,
          err: (e as Error).message,
        }));
      }
    })();
  }, [installed, server]);
  return st;
}

function Progress({ open, server, onClose }: { open: boolean; server: Created; onClose: () => void }) {
  const st = useQuery({
    queryKey: ['admin', 'server', server.uuid, 'install'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/servers/{server}', { params: { path: { server: server.uuid } } } as never),
      ).then((d) => (d as { server: { status: string | null } }).server.status),
    refetchInterval: (q) => (q.state.data === 'installing' || q.state.data === undefined ? 3000 : false),
  });
  const s = st.data;
  const failed = s === 'install_failed';
  const installed = s === null;
  const setup = useFirstSetup(server, installed);
  const f = server.first;
  const setupDone = !f || (setup.inst === 'ok' && (!server.preset || setup.preset === 'ok'));
  const setupBad = setup.inst === 'bad' || setup.preset === 'bad';
  const done = installed && setupDone;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="md"
      icon={failed ? 'x' : done ? 'check' : 'download'}
      iconTone={failed ? 'bad' : 'acc'}
      title={
        failed
          ? `${server.name}: install failed`
          : done
            ? `${server.name} is ready`
            : `Installing ${server.name}`
      }
      description={
        failed
          ? 'Open it to read the install log and try again.'
          : 'You can close this; the install keeps going.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Link className="pbtn wh" to="/manage/servers/$id" params={{ id: server.uuid }} onClick={onClose}>
            Open server
          </Link>
        </>
      }
    >
      <div className="mrv-ck">
        <div className="ok">
          <Icon name="check" size={14} label="Done" />
          <span>Server created</span>
          <small>{server.uuid.slice(0, 8)}</small>
        </div>
        <div className={failed ? 'bd' : installed ? 'ok' : ''}>
          <Icon
            name={failed ? 'x' : installed ? 'check' : 'refresh'}
            size={14}
            label={failed ? 'Failed' : installed ? 'Done' : 'Working'}
          />
          <span>{failed ? 'Install failed' : installed ? 'Server set up' : 'Setting up the server…'}</span>
          <small>{installed && !f ? 'Stopped until its owner starts it' : ''}</small>
        </div>
        {f ? (
          <SetupRow
            state={setup.inst}
            label={`${f.name} ${f.version}`}
            doing={`Installing ${f.name} ${f.version}…`}
            done={`${f.name} ${f.version} installed`}
          />
        ) : null}
        {server.preset ? (
          <SetupRow
            state={setup.preset}
            label={server.preset.name}
            doing={`Adding ${server.preset.name}…`}
            done={`${server.preset.name} added`}
          />
        ) : null}
        {setupBad ? (
          <p className="hint" role="alert" style={{ margin: 0 }}>
            {setup.err} Open the server’s Instances page to finish.
          </p>
        ) : null}
      </div>
    </RichDialog>
  );
}

function SetupRow({
  state,
  label,
  doing,
  done,
}: {
  state: SetupState;
  label: string;
  doing: string;
  done: string;
}) {
  return (
    <div className={state === 'bad' ? 'bd' : state === 'ok' ? 'ok' : ''}>
      <Icon
        name={state === 'bad' ? 'x' : state === 'ok' ? 'check' : state === 'run' ? 'refresh' : 'clock'}
        size={14}
        label={state === 'bad' ? 'Failed' : state === 'ok' ? 'Done' : state === 'run' ? 'Working' : 'Waiting'}
      />
      <span>
        {state === 'ok' ? done : state === 'run' ? doing : state === 'bad' ? `${label} failed` : label}
      </span>
      <small>{state === 'wait' ? 'After the server install' : ''}</small>
    </div>
  );
}

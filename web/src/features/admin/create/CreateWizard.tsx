// Admin › Create server, "Focus" (owner, 2026-11-22; shadcn + ReUI, outside the design system: docs/DESIGN_GAPS.md).
// One question per screen: name, game, owner, node and address, software, size, review. Picking an answer moves on
// by itself, Enter continues, the body slides the way you travel, and a ReUI stepper drawn as a segmented bar shows how far along you are.
// After Create: the server's own install, then (H0rizon egg) the first instance from MCJars and a preset, then (a
// proxy) the network wiring in proxyWiring.ts. Core routes only [Verified: openapi 1.2.9]: GET /api/admin/nests,
// /nests/{nest}/eggs, /nests/{nest}/eggs/{egg} (+ /variables), /api/admin/users?search,
// /api/admin/nodes/{node}/allocations/available, POST /api/admin/servers, GET /api/admin/servers/{server}.
// The address preselects a random free port from the node's port pools (extension 1.7, Networking:
// GET /api/admin/h0rizon/networking/nodes/{node}/pick); a node without pools keeps the first free address.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminUser } from '@h0/core/api/types';
import { javaOfImage } from '@h0/core/instances';
import { typeIdOf } from '@h0/core/mcjars';
import { isH0Egg } from '@h0/core/minecraft/gameRoot';
import { toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Box,
  Check,
  CircleAlert,
  Cpu,
  ExternalLink,
  HardDrive,
  Layers,
  Loader2,
  MemoryStick,
  Search,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { importZip } from '@/features/instances/api';
import { type FirstSetup, runFirstInstall } from '@/features/instances/firstSetup';
import { installModpack, type Modpack } from '@/features/instances/modpack';
import { Initials } from '@/shell/ServerIcon';
import { adminKey, all, h0json, type NodeLive, useNodesLive } from '../api';
import { Avatar, AvatarFallback } from '../ui-shad/avatar';
import { Badge } from '../ui-shad/badge';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui-shad/dialog';
import { Input } from '../ui-shad/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui-shad/select';
import { Slider } from '../ui-shad/slider';
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from '../ui-shad/stepper';
import { ToggleGroup, ToggleGroupItem } from '../ui-shad/toggle-group';
import { useSwLists } from './lists';
import { defaultSw, type Sw, SwCtx, type SwLists, swLabel, swValid } from './model';
import { dragsFiles, readPack } from './packFile';
import { type WireStep, wireProxy } from './proxyWiring';
import { Ruler } from './sw/Ruler';

interface Egg {
  uuid: string;
  name: string;
  description?: string | null;
  /** the H0rizon egg runs `.h0/boot.sh`, whatever it's called */
  startup_commands?: Record<string, string>;
  nest: { uuid: string; name: string };
}
interface EggVar {
  env_variable: string;
  name: string;
  description?: string | null;
  default_value?: string | null;
  user_editable?: boolean;
  is_secret: boolean;
}
interface Alloc {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
}
/** The extension's pool pick: `pools` false when the node has none; `allocation` null when they are full. */
interface PoolPick {
  pools: boolean;
  allocation: Alloc | null;
}

interface Draft {
  name: string;
  egg: Egg | null;
  owner: AdminUser | null;
  node: NodeLive | null;
  alloc: string;
  memory: number;
  disk: number;
  cpu: number;
  backups: number;
  databases: number;
  vars: Record<string, string>;
  image: string;
  sw: Sw;
}
const emptyDraft = (): Draft => ({
  name: '',
  egg: null,
  owner: null,
  node: null,
  alloc: '',
  memory: 4096,
  disk: 20480,
  cpu: 200,
  backups: 3,
  databases: 0,
  vars: {},
  image: '',
  sw: defaultSw(),
});

const SIZES = [
  {
    id: 's',
    name: 'Small',
    note: 'A few friends, vanilla or light plugins',
    memory: 2048,
    disk: 10240,
    cpu: 100,
  },
  { id: 'm', name: 'Medium', note: 'A community SMP with plugins', memory: 4096, disk: 20480, cpu: 200 },
  { id: 'l', name: 'Large', note: 'Modpacks or 50+ players', memory: 8192, disk: 51200, cpu: 400 },
] as const;

const QUESTIONS = [
  ['What should it be called?', 'Owners can rename it later.'],
  ['What does it run?', 'Every Minecraft server uses H0rizon.'],
  ['Who owns it?', 'They can invite others later.'],
  ['Where should it run?', 'The emptiest node is usually best.'],
  ['What should it run?', 'Installed as its first instance. The owner can add more later.'],
  ['How big?', 'You can change this any time.'],
  ['Ready to create it?', 'The install starts right away.'],
] as const;

export const gb = (mb: number) => (mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`);
const initials = (s: string) => (s.match(/[\p{L}\p{N}]/gu) ?? []).slice(0, 2).join('').toUpperCase() || '?';
const addrOf = (a: Alloc) => `${a.ip_alias || a.ip}:${a.port}`;
const isH0 = (d: Draft) => !!d.egg && isH0Egg(d.egg);
const isProxy = (sw: Sw) => sw.start === 'software' && sw.type === 'proxy';

function useEggs(enabled: boolean) {
  return useQuery({
    queryKey: [...adminKey.eggs, 'full'],
    enabled,
    queryFn: async (): Promise<Egg[]> => {
      const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
      const lists = await Promise.all(
        nests.map((n) =>
          all<{
            uuid: string;
            name: string;
            description?: string | null;
            startup_commands?: Record<string, string>;
          }>(`/api/admin/nests/${n.uuid}/eggs`, 'eggs')
            .then((es) => es.map((e) => ({ ...e, nest: n })))
            .catch(() => []),
        ),
      );
      // the H0rizon multi-instance egg first (every Minecraft server uses it, owner 2026-11-18)
      return lists.flat().sort((a, b) => Number(isH0Egg(b)) - Number(isH0Egg(a)));
    },
    staleTime: 600_000,
  });
}

/** A selectable card row; `role=radio` inside a radiogroup. */
function PickCard({
  checked,
  disabled,
  onPick,
  children,
  className,
}: {
  checked: boolean;
  disabled?: boolean;
  onPick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onPick}
      className={cn(
        'group relative flex w-full min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-left text-sm outline-none',
        'transition-[border-color,background-color,box-shadow,transform] duration-150 ease-(--ease-out)',
        'focus-visible:ring-ring/50 focus-visible:ring-[3px] active:scale-[0.99]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-primary/70 bg-accent/60 ring-primary/20 ring-1' : 'hover:bg-accent/40',
        className,
      )}
    >
      {children}
      <span
        className={cn(
          'ml-auto flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors',
          checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
        )}
      >
        {checked ? <Check className="anim-pop size-3" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="bg-muted text-muted-foreground pointer-events-none inline-flex h-5 items-center rounded border px-1.5 font-mono text-[10px] font-medium">
    {children}
  </kbd>
);

function NodeMeter({ n }: { n: NodeLive }) {
  const s = n.stats;
  if (!s) return <span className="text-muted-foreground ml-auto text-xs">Not answering</span>;
  const used = Math.round((s.memory.used / s.memory.total) * 100);
  return (
    <span className="ml-auto flex items-center gap-2">
      <span className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
        <span
          className={cn(
            'block h-full rounded-full',
            used >= 90 ? 'bg-[var(--bad)]' : used >= 75 ? 'bg-warning' : 'bg-success',
          )}
          style={{ width: `${used}%` }}
        />
      </span>
      <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
        {Math.max(0, Math.round((s.memory.total - s.memory.used) / 1024 ** 3))} GB free
      </span>
    </span>
  );
}

function SliderRow(p: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="grid gap-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{p.label}</span>
        <span className="text-sm tabular-nums">{p.fmt(p.value)}</span>
      </div>
      <Slider
        aria-label={p.label}
        value={[p.value]}
        min={p.min}
        max={p.max}
        step={p.step}
        onValueChange={([v]) => v !== undefined && p.onChange(v)}
      />
    </div>
  );
}

function Counter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
      <span className="text-sm">{label}</span>
      <Input
        aria-label={label}
        inputMode="numeric"
        className="h-7 w-14 text-right tabular-nums"
        value={String(value)}
        onChange={(e) => onChange(Math.min(1000, Number(e.target.value.replace(/\D/g, '') || 0)))}
      />
    </div>
  );
}

export function CreateWizard({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(emptyDraft);
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState(1);
  const [size, setSize] = useState<string>('m');
  const [userQ, setUserQ] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const autoT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const setSw = (p: Partial<Sw>) => setD((x) => ({ ...x, sw: { ...x.sw, ...p } }));
  const h0 = isH0(d);
  // a modpack zip dropped anywhere on the dialog, on the software step (owner, 2026-11-27): the counter keeps the
  // overlay up while the drag crosses child elements
  const [dropOver, setDropOver] = useState(false);
  const dragDepth = useRef(0);
  // while the wizard is open a stray file drop never makes the browser open the file; a cancelled or finished drag,
  // or leaving the software step, always takes the overlay down
  useEffect(() => {
    if (!open) return;
    const hide = () => {
      dragDepth.current = 0;
      setDropOver(false);
    };
    const block = (e: DragEvent) => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      block(e);
      hide();
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) hide();
    };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', hide);
    window.addEventListener('dragleave', leave);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', hide);
      window.removeEventListener('dragleave', leave);
    };
  }, [open]);

  const eggs = useEggs(open);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `set`/`setSw` are plain setState wrappers; the listed values are the triggers
  useEffect(() => {
    if (!open || d.egg) return;
    const first = eggs.data?.find(isH0Egg);
    if (first) set({ egg: first });
  }, [open, d.egg, eggs.data]);
  const users = useQuery({
    queryKey: ['admin', 'users', 'search', userQ],
    enabled: open && step === 3,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/users', {
          params: { query: { page: 1, search: userQ || undefined, per_page: 8 } },
        }),
      ).then((r) => r.users.data as AdminUser[]),
    placeholderData: (p) => p,
  });
  const nodes = useNodesLive();
  const locations = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of nodes.data ?? []) m.set(n.node.location.uuid, n.node.location.name);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [nodes.data]);
  const loc = location || d.node?.node.location.uuid || locations[0]?.value || '';
  const here = (nodes.data ?? []).filter((n) => n.node.location.uuid === loc);
  const allocs = useQuery({
    queryKey: ['admin', 'node', d.node?.node.uuid, 'allocations', 'available'],
    enabled: open && !!d.node,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/allocations/available', {
          params: { path: { node: d.node?.node.uuid ?? '' }, query: { page: 1, per_page: 100 } },
        }),
      ).then((r) => r.allocations.data as Alloc[]),
  });
  const pick = useQuery({
    queryKey: ['admin', 'node', d.node?.node.uuid, 'allocations', 'pool-pick'],
    enabled: open && !!d.node,
    retry: false,
    queryFn: () =>
      h0json<PoolPick>(
        'GET',
        `/api/admin/h0rizon/networking/nodes/${encodeURIComponent(d.node?.node.uuid ?? '')}/pick`,
      ),
  });
  // the pool's pick may sit past the first 100 free addresses: list it first
  const addrs = useMemo(() => {
    const list = allocs.data ?? [];
    const p = pick.data?.allocation;
    return p && !list.some((a) => a.uuid === p.uuid) ? [p, ...list] : list;
  }, [allocs.data, pick.data]);
  const poolsFull = !!pick.data?.pools && !pick.data.allocation;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `set`/`setSw` are plain setState wrappers; the listed values are the triggers
  useEffect(() => {
    if (d.alloc || !allocs.data || pick.isPending) return;
    const p = pick.data?.allocation;
    if (p) set({ alloc: p.uuid });
    // a node without pools (or an extension without Networking) keeps the old choice: the first free address
    else if (!pick.data?.pools && allocs.data[0]) set({ alloc: allocs.data[0].uuid });
  }, [allocs.data, pick.data, pick.isPending, d.alloc]);
  const detail = useQuery({
    queryKey: ['admin', 'egg', d.egg?.uuid],
    enabled: open && !!d.egg,
    queryFn: async () => {
      const p = { params: { path: { nest: d.egg?.nest.uuid ?? '', egg: d.egg?.uuid ?? '' } } } as never;
      const [e, v] = await Promise.all([
        unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}', p)),
        unwrap(api.GET('/api/admin/nests/{nest}/eggs/{egg}/variables', p)),
      ]);
      return {
        egg: (
          e as { egg: { startup_commands: Record<string, string>; docker_images: Record<string, string> } }
        ).egg,
        vars: (v as { variables: EggVar[] }).variables,
      };
    },
  });
  // a new egg brings its first image and its variables' defaults
  useEffect(() => {
    const e = detail.data;
    if (!e) return;
    setD((x) => ({
      ...x,
      image: Object.values(e.egg.docker_images)[0] ?? '',
      vars: Object.fromEntries(e.vars.map((v) => [v.env_variable, v.default_value ?? ''])),
    }));
  }, [detail.data]);
  const images = Object.values(detail.data?.egg.docker_images ?? {});
  const startup = Object.values(detail.data?.egg.startup_commands ?? {})[0] ?? '';

  const L = useSwLists(open && h0, d.sw, d.owner?.uuid ?? null);
  // the newest release and build once they load (and after switching software or version)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `set`/`setSw` are plain setState wrappers; the listed values are the triggers
  useEffect(() => {
    if (d.sw.start !== 'software') return;
    const list = d.sw.type === 'proxy' || d.sw.channel === 'releases' ? L.RELEASES : L.SNAPSHOTS;
    if (list.length && !list.some((v) => v.id === d.sw.version)) setSw({ version: list[0]!.id, build: '' });
    else if (L.BUILDS.length && !L.BUILDS.includes(d.sw.build)) setSw({ build: L.BUILDS[0]! });
  }, [L.RELEASES, L.SNAPSHOTS, L.BUILDS, d.sw.start, d.sw.type, d.sw.channel, d.sw.version, d.sw.build]);
  // a proxy's network starts with up to four of the owner's servers drawn, none wired in
  // biome-ignore lint/correctness/useExhaustiveDependencies: `set`/`setSw` are plain setState wrappers; the listed values are the triggers
  useEffect(() => {
    if (!d.sw.shown.length && L.NETWORK.length) setSw({ shown: L.NETWORK.slice(0, 4).map((n) => n.id) });
  }, [L.NETWORK, d.sw.shown.length]);
  // the image follows the chosen version's Java (names differ per egg: compare the number)
  const ver = [...L.RELEASES, ...L.SNAPSHOTS].find((v) => v.id === d.sw.version);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `set`/`setSw` are plain setState wrappers; the listed values are the triggers
  useEffect(() => {
    const j = ver?.java === 16 ? 17 : ver?.java;
    const img = j ? images.find((i) => javaOfImage(i) === j) : null;
    // only when the Java changes, so a manual pick on Review sticks
    if (h0 && img) set({ image: img });
  }, [ver?.java, images.join('|'), h0]);

  const editableVars = (detail.data?.vars ?? []).filter((v) => v.user_editable !== false);
  const OK = [
    () => d.name.trim().length > 0,
    () => !!d.egg,
    () => !!d.owner,
    () => !!d.node && !!d.alloc,
    () => (h0 ? swValid(d.sw, L) : true),
    () => d.memory > 0 && d.disk > 0,
    () => !!d.image && !!startup.trim() && !busy,
  ];
  const total = QUESTIONS.length;
  const go = (s: number) => {
    clearTimeout(autoT.current);
    setDir(s > step ? 1 : -1);
    setStep(s);
  };
  const next = () => {
    if (!OK[step - 1]!()) return;
    if (step < total) go(step + 1);
    else void create();
  };
  /** Picking an answer moves on after a beat, so the check mark registers before the slide. */
  const pickThen = (p: Partial<Draft>) => {
    set(p);
    clearTimeout(autoT.current);
    autoT.current = setTimeout(() => go(step + 1), 220);
  };
  useEffect(() => () => clearTimeout(autoT.current), []);

  const first = (): FirstSetup | null => {
    if (!h0) return null;
    const sw = d.sw;
    if (sw.start === 'modpack' && !sw.pack && sw.upload) {
      const u = sw.upload;
      const t = L.types.data?.find((x) => x.slug === u.software);
      return {
        type: t?.id ?? typeIdOf(u.software),
        slug: u.software,
        name: t?.name ?? u.software,
        version: u.version,
        java: null,
        build: null,
        buildName: null,
      };
    }
    if (sw.start === 'modpack') {
      const m = sw.pack;
      if (!m) return null;
      const t = L.types.data?.find((x) => x.slug === m.software);
      return {
        type: t?.id ?? typeIdOf(m.software),
        slug: m.software,
        name: t?.name ?? m.software,
        version: m.version,
        java: null,
        build: null,
        buildName: null,
      };
    }
    if (sw.start === 'preset') {
      const p = L.PRESETS.find((x) => x.id === sw.modpack);
      if (!p) return null;
      const t = L.types.data?.find((x) => x.slug === p.software);
      return {
        type: t?.id ?? typeIdOf(p.software),
        slug: p.software,
        name: t?.name ?? p.software,
        version: p.version,
        java: null,
        build: null,
        buildName: null,
      };
    }
    const t = L.types.data?.find((x) => x.slug === sw.tile);
    const b = L.builds.find((x) => x.label === sw.build);
    return {
      type: t?.id ?? typeIdOf(sw.tile),
      slug: sw.tile,
      name: t?.name ?? sw.tile,
      version: sw.version,
      java: ver?.java ?? null,
      build: b?.id ?? null,
      buildName: b ? sw.build.split(' · ')[0]! : null,
    };
  };

  const create = async () => {
    const { egg, owner, node } = d;
    if (!egg || !owner || !node) return;
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        api.POST('/api/admin/servers', {
          body: {
            node_uuid: node.node.uuid,
            owner_uuid: owner.uuid,
            egg_uuid: egg.uuid,
            allocation_uuid: d.alloc,
            allocation_uuids: [],
            start_on_completion: false,
            skip_installer: false,
            name: d.name.trim(),
            limits: { memory: d.memory, disk: d.disk, cpu: d.cpu, swap: 0, memory_overhead: 0 },
            pinned_cpus: [],
            startup: startup.trim(),
            image: d.image,
            hugepages_passthrough_enabled: false,
            kvm_passthrough_enabled: false,
            feature_limits: { allocations: 1, databases: d.databases, backups: d.backups, schedules: 5 },
            variables: Object.entries(d.vars).map(([env_variable, value]) => ({ env_variable, value })),
          } as never,
        }),
      );
      const s = (r as { server: { uuid: string; name: string } }).server;
      const preset = h0 && d.sw.start === 'preset' ? L.PRESETS.find((x) => x.id === d.sw.modpack) : null;
      const alloc = addrs.find((a) => a.uuid === d.alloc);
      setCreated({
        uuid: s.uuid,
        name: s.name,
        nodeName: node.node.name,
        first: first(),
        preset: preset ? { slug: preset.slug, name: preset.name } : null,
        pack: h0 && d.sw.start === 'modpack' ? d.sw.pack : null,
        upload: h0 && d.sw.start === 'modpack' && !d.sw.pack ? (d.sw.upload?.file ?? null) : null,
        image: d.image,
        images,
        startup: startup.trim(),
        proxy:
          h0 && isProxy(d.sw) && alloc
            ? {
                kind: d.sw.tile as 'velocity' | 'bungeecord' | 'waterfall',
                forwarding: d.sw.tile === 'velocity' ? d.sw.forwarding : 'legacy',
                port: alloc.port,
                backends: d.sw.connect.flatMap((id) => {
                  const n = L.NETWORK.find((x) => x.id === id);
                  return n
                    ? [{ uuid: n.id, name: n.name, startup: n.startup, egg: n.egg, address: n.address }]
                    : [];
                }),
                outside: d.sw.outside,
              }
            : null,
      });
      await qc.invalidateQueries({ queryKey: adminKey.servers });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o)
      setTimeout(() => {
        setD(emptyDraft());
        setStep(1);
        setSize('m');
        setCreated(null);
        setError(null);
        setUserQ('');
        setLocation('');
      }, 200);
  };
  const [q, sub] = QUESTIONS[step - 1]!;
  const creating = !!created;
  const canDrop = step === 5 && h0 && !creating;
  useEffect(() => {
    if (!canDrop) {
      dragDepth.current = 0;
      setDropOver(false);
    }
  }, [canDrop]);
  const swNetName = (id: string) => L.NETWORK.find((n) => n.id === id)?.name ?? 'server';
  const summary = {
    runs: `${d.egg?.name ?? '—'}${h0 ? ` · ${swLabel(d.sw, L)}` : ''}`,
    network: [
      ...d.sw.connect.map((id, i) => `${swNetName(id)}${i === 0 ? ' (lobby)' : ''}`),
      ...d.sw.outside,
    ].join(', '),
    where: d.node
      ? `${d.node.node.name} · ${(() => {
          const a = addrs.find((x) => x.uuid === d.alloc);
          return a ? addrOf(a) : '—';
        })()}`
      : '—',
    size: `${gb(d.memory)} memory · ${gb(d.disk)} disk · ${d.cpu ? `${d.cpu / 100} thread${d.cpu === 100 ? '' : 's'}` : 'any CPU'}`,
    extras: `${d.backups} backups · ${d.databases} database${d.databases === 1 ? '' : 's'}`,
  };

  return (
    <SwCtx.Provider value={L as SwLists}>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent
          overlayClassName="h0d-scrim"
          className={cn(
            'h0d-surface h0d-wizard flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0',
            // the software step needs room for its timeline; the dialog grows to it and back (with AutoHeight)
            'transition-[max-width] duration-300 ease-(--ease-in-out) motion-reduce:transition-none',
            step === 5 && !creating && h0 ? 'sm:max-w-[880px]' : 'sm:max-w-[480px]',
          )}
          {...(canDrop
            ? {
                onDragEnter: (e: React.DragEvent) => {
                  if (!dragsFiles(e)) return;
                  e.preventDefault();
                  dragDepth.current += 1;
                  setDropOver(true);
                },
                onDragOver: (e: React.DragEvent) => {
                  if (!dragsFiles(e)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                },
                onDragLeave: () => {
                  dragDepth.current = Math.max(0, dragDepth.current - 1);
                  if (!dragDepth.current) setDropOver(false);
                },
                onDrop: (e: React.DragEvent) => {
                  if (!dragsFiles(e)) return;
                  e.preventDefault();
                  dragDepth.current = 0;
                  setDropOver(false);
                  const f = e.dataTransfer.files[0];
                  if (!f) return;
                  readPack(f)
                    .then((upload) => setSw({ start: 'modpack', pack: null, upload }))
                    .catch((x: Error) =>
                      toast({ title: `${f.name} can’t be used`, description: x.message, tone: 'error' }),
                    );
                },
              }
            : {})}
          onKeyDown={(e) => {
            const t = e.target as HTMLElement;
            if (
              e.key === 'Enter' &&
              !creating &&
              t.tagName !== 'BUTTON' &&
              !t.closest('[role=listbox],form,[cmdk-root]')
            ) {
              e.preventDefault();
              next();
            }
          }}
        >
          {dropOver ? (
            <div
              aria-hidden="true"
              className="h0-drop pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-xl border-2 border-dashed border-brand/70 bg-background/85 backdrop-blur-[2px]"
            >
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="grid size-10 place-items-center rounded-full bg-brand/15 text-brand">
                  <Upload className="size-5" />
                </span>
                <p className="font-medium text-sm">Drop the modpack zip</p>
                <p className="text-muted-foreground text-xs">
                  Its loader and Minecraft version are read from it
                </p>
              </div>
            </div>
          ) : null}
          <div className="shrink-0 px-5 pt-5">
            {/* decorative: the "5 of 7" text carries the progress */}
            <Stepper value={creating ? total + 1 : step} className="mb-6 pr-8" aria-hidden="true">
              <StepperNav className="gap-1">
                {QUESTIONS.map(([t], i) => (
                  <StepperItem key={t} step={i + 1} className="flex-1">
                    <StepperTrigger
                      className="w-full flex-col items-stretch rounded-full"
                      tabIndex={-1}
                      aria-label={`Step ${i + 1}`}
                    >
                      <StepperIndicator className="bg-muted h-1 w-full rounded-full transition-colors duration-200 data-[state=active]:bg-primary/60 data-[state=completed]:bg-primary [&>div]:hidden" />
                    </StepperTrigger>
                  </StepperItem>
                ))}
              </StepperNav>
            </Stepper>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => go(step - 1)}
                disabled={step === 1 || creating}
                className="text-muted-foreground hover:text-foreground -ml-1 flex items-center gap-1 rounded px-1 text-xs transition-colors disabled:invisible"
              >
                <ArrowLeft className="size-3" /> Back
              </button>
              <span className="text-muted-foreground text-xs tabular-nums">
                {creating ? 'Creating' : `${step} of ${total}`}
              </span>
            </div>
          </div>

          <AutoHeight>
            <div
              key={creating ? 'c' : step}
              className="anim-step-x min-h-[330px] px-5 pt-4 pb-5"
              style={{ ['--from-x' as string]: `${dir * 16}px` }}
            >
              <DialogTitle className="h0d-title h0d-title-lg">{creating ? created.name : q}</DialogTitle>
              <DialogDescription className="text-muted-foreground mt-1 mb-6 text-sm">
                {creating
                  ? created.first
                    ? 'Keep this open until it finishes: the first instance and any wiring run from this browser.'
                    : 'You can close this; the install keeps going on the node.'
                  : sub}
              </DialogDescription>

              {created ? (
                <InstallProgress server={created} onClose={() => close(false)} />
              ) : step === 1 ? (
                <Input
                  autoFocus
                  aria-label="Name"
                  className="h-12 text-lg md:text-lg"
                  placeholder="survival"
                  value={d.name}
                  maxLength={191}
                  onChange={(e) => set({ name: e.target.value })}
                />
              ) : step === 2 ? (
                <div role="radiogroup" aria-label="Start from" className="grid gap-2">
                  {eggs.isLoading ? <Loading /> : null}
                  {(eggs.data ?? []).map((e) => (
                    <PickCard
                      key={e.uuid}
                      checked={d.egg?.uuid === e.uuid}
                      onPick={() => pickThen({ egg: e })}
                      className="py-3"
                    >
                      <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-md">
                        {isH0Egg(e) ? <Layers className="size-4" /> : <Box className="size-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 font-medium">
                          {e.name}
                          {isH0Egg(e) ? (
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                              Recommended
                            </Badge>
                          ) : null}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {e.nest.name}
                          {e.description ? ` · ${e.description}` : ''}
                        </span>
                      </span>
                    </PickCard>
                  ))}
                </div>
              ) : step === 3 ? (
                <div className="grid gap-3">
                  <div className="relative">
                    <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                    <Input
                      autoFocus
                      aria-label="Find a user"
                      className="pl-9"
                      placeholder="Find by username or email"
                      value={userQ}
                      onChange={(e) => setUserQ(e.target.value)}
                    />
                  </div>
                  <div role="radiogroup" aria-label="Owner" className="grid gap-2 sm:grid-cols-2">
                    {(users.data ?? []).map((u) => (
                      <PickCard
                        key={u.uuid}
                        checked={d.owner?.uuid === u.uuid}
                        onPick={() =>
                          pickThen(
                            d.owner?.uuid === u.uuid
                              ? { owner: u }
                              : { owner: u, sw: { ...d.sw, connect: [], shown: [] } },
                          )
                        }
                        className="py-3"
                      >
                        <Avatar className="size-8">
                          <AvatarFallback className="text-[11px]">{initials(u.username)}</AvatarFallback>
                        </Avatar>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{u.username}</span>
                          <span className="text-muted-foreground block truncate text-xs" title={u.email}>
                            {u.email}
                          </span>
                        </span>
                      </PickCard>
                    ))}
                  </div>
                  {users.isLoading ? (
                    <Loading />
                  ) : users.data && !users.data.length ? (
                    <p className="text-muted-foreground text-sm">Nobody matches.</p>
                  ) : null}
                </div>
              ) : step === 4 ? (
                <div className="grid gap-4">
                  {locations.length > 1 ? (
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      value={loc}
                      onValueChange={(v) => v && setLocation(v)}
                      className="w-full"
                      aria-label="Location"
                    >
                      {locations.map((l) => (
                        <ToggleGroupItem key={l.value} value={l.value} className="flex-1">
                          {l.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  ) : null}
                  <div role="radiogroup" aria-label="Node" className="grid gap-2">
                    {nodes.isLoading ? <Loading /> : null}
                    {here.map((n) => {
                      const off =
                        n.node.maintenance_enabled || n.node.deployment_enabled === false || !n.stats;
                      const servers = Object.keys(n.resources ?? {}).length;
                      return (
                        <PickCard
                          key={n.node.uuid}
                          checked={d.node?.node.uuid === n.node.uuid}
                          disabled={off}
                          onPick={() =>
                            set({ node: n, alloc: d.node?.node.uuid === n.node.uuid ? d.alloc : '' })
                          }
                        >
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 font-medium">
                              <span className="font-mono">{n.node.name}</span>
                              {n.node.maintenance_enabled ? (
                                <Badge variant="outline" className="h-4 gap-1 px-1.5 text-[10px]">
                                  <Wrench className="size-2.5" /> Maintenance
                                </Badge>
                              ) : null}
                            </span>
                            <span className="text-muted-foreground text-xs">
                              {n.node.deployment_enabled === false
                                ? 'Deployment off'
                                : `${servers} server${servers === 1 ? '' : 's'}`}
                              {n.stats
                                ? ` · ${Math.max(0, Math.round((n.stats.disk.total - n.stats.disk.used) / 1024 ** 3))} GB disk free`
                                : ''}
                            </span>
                          </span>
                          <NodeMeter n={n} />
                        </PickCard>
                      );
                    })}
                  </div>
                  {d.node ? (
                    <Field
                      label="Address"
                      hint={
                        poolsFull
                          ? `Every port pool on ${d.node.node.name} is full: add ports in Networking, or pick an address outside the pools.`
                          : pick.data?.allocation && d.alloc === pick.data.allocation.uuid
                            ? 'A free port from the node’s pool, open for TCP and UDP.'
                            : allocs.data
                              ? `${allocs.data.length} free on ${d.node.node.name}.`
                              : undefined
                      }
                    >
                      <Select value={d.alloc || undefined} onValueChange={(alloc) => set({ alloc })}>
                        <SelectTrigger className="w-full font-mono" aria-label="Address">
                          <SelectValue
                            placeholder={allocs.isLoading ? 'Loading…' : 'No free address on this node'}
                          />
                        </SelectTrigger>
                        {/* a dropdown under the field, 18rem tall: aligned to the chosen item (the default) the list
                            ignores the height and fills the window with a pool of thousands of ports */}
                        <SelectContent position="popper" className="max-h-72">
                          {addrs.map((a) => (
                            <SelectItem key={a.uuid} value={a.uuid} className="font-mono">
                              {addrOf(a)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                </div>
              ) : step === 5 ? (
                h0 ? (
                  <Ruler sw={d.sw} set={setSw} name={d.name} />
                ) : editableVars.length ? (
                  <div className="grid gap-3">
                    {editableVars.map((v) => (
                      <Field key={v.env_variable} label={v.name} hint={v.description ?? undefined}>
                        <Input
                          aria-label={v.name}
                          className="font-mono"
                          type={v.is_secret ? 'password' : 'text'}
                          value={d.vars[v.env_variable] ?? ''}
                          onChange={(e) => set({ vars: { ...d.vars, [v.env_variable]: e.target.value } })}
                        />
                      </Field>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
                    {d.egg?.name} installs its own game files. Nothing to choose here.
                  </p>
                )
              ) : step === 6 ? (
                <div className="grid gap-2">
                  <div role="radiogroup" aria-label="Size" className="grid gap-2">
                    {SIZES.map((s) => (
                      <PickCard
                        key={s.id}
                        checked={size === s.id}
                        onPick={() => {
                          setSize(s.id);
                          set({ memory: s.memory, disk: s.disk, cpu: s.cpu });
                        }}
                        className="py-3"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{s.name}</span>
                          <span className="text-muted-foreground block text-xs">{s.note}</span>
                        </span>
                        <span className="text-muted-foreground flex gap-3 text-xs tabular-nums">
                          <span className="flex items-center gap-1">
                            <MemoryStick className="size-3" />
                            {gb(s.memory)}
                          </span>
                          <span className="flex items-center gap-1">
                            <HardDrive className="size-3" />
                            {gb(s.disk)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Cpu className="size-3" />
                            {s.cpu / 100}
                          </span>
                        </span>
                      </PickCard>
                    ))}
                    <PickCard checked={size === 'custom'} onPick={() => setSize('custom')} className="py-3">
                      <span className="font-medium">Custom</span>
                    </PickCard>
                  </div>
                  {size === 'custom' ? (
                    <div className="anim-step mt-3 grid gap-5 rounded-lg border p-4">
                      <SliderRow
                        label="Memory"
                        value={d.memory}
                        min={512}
                        max={32768}
                        step={512}
                        fmt={gb}
                        onChange={(memory) => set({ memory })}
                      />
                      <SliderRow
                        label="Disk"
                        value={d.disk}
                        min={1024}
                        max={204800}
                        step={1024}
                        fmt={gb}
                        onChange={(disk) => set({ disk })}
                      />
                      <SliderRow
                        label="CPU"
                        value={d.cpu}
                        min={0}
                        max={1600}
                        step={50}
                        fmt={(v) => (v ? `${v / 100} thread${v === 100 ? '' : 's'}` : 'No limit')}
                        onChange={(cpu) => set({ cpu })}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Counter label="Backups" value={d.backups} onChange={(backups) => set({ backups })} />
                        <Counter
                          label="Databases"
                          value={d.databases}
                          onChange={(databases) => set({ databases })}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-3">
                  <div className="bg-muted/30 rounded-xl border p-5">
                    <div className="mb-4 flex items-center gap-3 border-b pb-4">
                      <Initials name={d.name || '?'} size={44} />
                      <div className="min-w-0">
                        <p className="h0-serif truncate text-[22px] leading-7">{d.name}</p>
                        <p className="text-muted-foreground truncate text-sm">for {d.owner?.username}</p>
                      </div>
                    </div>
                    <dl className="grid gap-2.5 text-sm">
                      {(
                        [
                          ['Runs', summary.runs, h0 ? 5 : 2],
                          ...(h0 && isProxy(d.sw) ? ([['Joins', summary.network, 5]] as const) : []),
                          ['On', summary.where, 4],
                          ['Size', summary.size, 6],
                          ['Extras', summary.extras, 6],
                        ] as const
                      ).map(([k, v, s]) => (
                        <div key={k} className="grid grid-cols-[56px_1fr] gap-2">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="min-w-0">
                            <button
                              type="button"
                              onClick={() => go(s)}
                              className="hover:decoration-foreground text-left underline decoration-transparent underline-offset-4 transition-colors [overflow-wrap:anywhere]"
                            >
                              {v}
                            </button>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  {images.length > 1 ? (
                    <Field label="Image" hint={h0 ? 'Follows the Java the chosen version needs.' : undefined}>
                      <Select value={d.image} onValueChange={(image) => set({ image })}>
                        <SelectTrigger className="w-full font-mono text-xs" aria-label="Image">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {images.map((i) => (
                            <SelectItem key={i} value={i} className="font-mono text-xs">
                              {i}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                  {error ? (
                    <p role="alert" className="text-[var(--bad)] flex items-start gap-2 text-sm">
                      <CircleAlert className="mt-0.5 size-4 shrink-0" /> Couldn’t create the server: {error}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </AutoHeight>

          {creating ? null : (
            <footer className="flex shrink-0 items-center gap-3 px-5 pt-1 pb-5">
              <span className="text-muted-foreground hidden items-center gap-1.5 text-xs sm:flex">
                <Kbd>↵</Kbd> {step === total ? 'create' : 'continue'}
              </span>
              <Button
                className={cn('ml-auto', step === total && 'px-6')}
                disabled={!OK[step - 1]!()}
                onClick={next}
              >
                {busy ? <Loader2 className="animate-spin" /> : null}
                {step === total ? 'Create server' : 'Continue'}
              </Button>
            </footer>
          )}
        </DialogContent>
      </Dialog>
    </SwCtx.Provider>
  );
}

/**
 * The wizard's body: its height follows the step inside, so the dialog grows and shrinks smoothly between steps
 * instead of jumping (owner, 2026-11-25). It scrolls once it reaches the dialog's max height. The first height
 * is set without a transition, and reduced motion turns the transition off (shad.css `.h0d-autoh`).
 */
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  // the scrollbar stays hidden while the height eases, so it doesn't flash for the 300ms of a resize
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const el = inner.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() =>
      setH((old) => {
        if (old !== null && old !== el.offsetHeight) setMoving(true);
        return el.offsetHeight;
      }),
    );
    ro.observe(el);
    setH(el.offsetHeight);
    const t = requestAnimationFrame(() => setReady(true));
    return () => (ro.disconnect(), cancelAnimationFrame(t));
  }, []);
  // reduced motion has no transition to end, and a capped height may not move: never leave the scroll off
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new height restarts the timer
  useEffect(() => {
    if (!moving) return;
    const t = setTimeout(() => setMoving(false), 340);
    return () => clearTimeout(t);
  }, [moving, h]);
  return (
    <div
      className={cn(
        'h0d-autoh h0-scroll min-h-0 overflow-x-hidden',
        moving && ready ? 'overflow-y-hidden' : 'overflow-y-auto',
        ready && 'is-ready',
      )}
      style={h === null ? undefined : { height: h }}
      onTransitionEnd={(e) => e.target === e.currentTarget && e.propertyName === 'height' && setMoving(false)}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}

const Loading = () => (
  <span className="text-muted-foreground flex items-center gap-2 text-sm">
    <Loader2 className="size-4 animate-spin" /> Loading…
  </span>
);

/* ---------------- After Create ---------------- */

interface Created {
  uuid: string;
  name: string;
  nodeName: string;
  first: FirstSetup | null;
  preset: { slug: string; name: string } | null;
  /** a Modrinth modpack, installed into the first instance after its loader */
  pack: Modpack | null;
  /** an uploaded modpack zip, unpacked into the first instance before its software is downloaded */
  upload: File | null;
  image: string;
  images: string[];
  startup: string;
  proxy: {
    kind: 'velocity' | 'bungeecord' | 'waterfall';
    forwarding: 'modern' | 'legacy';
    port: number;
    backends: { uuid: string; name: string; startup: string | null; egg: string; address: string }[];
    outside: string[];
  } | null;
}
type St = 'wait' | 'run' | 'ok' | 'bad';
interface Phase {
  title: string;
  sub: string;
  st: St;
}

/** Runs what follows the server's own install, once: the first instance and preset, then the proxy wiring. */
function useAfterInstall(server: Created, installed: boolean) {
  const [inst, setInst] = useState<St>('wait');
  const [preset, setPreset] = useState<St>('wait');
  const [pack, setPack] = useState<St>('wait');
  const [zip, setZip] = useState<St>('wait');
  const [zipSent, setZipSent] = useState<number | null>(null);
  const [wire, setWire] = useState<St>('wait');
  const [steps, setSteps] = useState<WireStep[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    const f = server.first;
    if (!installed || started.current) return;
    started.current = true;
    if (!f) return;
    const target = { uuid: server.uuid, image: server.image, images: server.images, canImage: true };
    (async () => {
      const up = server.upload;
      const slug = await runFirstInstall(target, f, server.preset, {
        start: false,
        prepare: up
          ? async (s) => {
              setZip('run');
              await importZip(
                server.uuid,
                s,
                up,
                () => undefined,
                (sent, total) => setZipSent(total ? Math.floor((sent / total) * 100) : null),
              );
              setZip('ok');
            }
          : undefined,
        onPhase: (p) =>
          p === 'inst'
            ? setInst('run')
            : p === 'inst-ok'
              ? setInst('ok')
              : p === 'preset'
                ? setPreset('run')
                : setPreset('ok'),
      });
      if (server.pack) {
        setPack('run');
        await installModpack(server.uuid, slug, server.pack, () => undefined);
        setPack('ok');
      }
      const px = server.proxy;
      if (!px) return;
      setWire('run');
      await wireProxy({
        proxy: { uuid: server.uuid, name: server.name, startup: server.startup, port: px.port },
        kind: px.kind,
        forwarding: px.forwarding,
        backends: px.backends,
        outside: px.outside,
        onStep: (s) => setSteps((xs) => [...xs.filter((x) => x.name !== s.name), s]),
      });
      setWire('ok');
    })().catch((e) => {
      setInst((x) => (x === 'run' ? 'bad' : x));
      setPreset((x) => (x === 'run' ? 'bad' : x));
      setPack((x) => (x === 'run' ? 'bad' : x));
      setZip((x) => (x === 'run' ? 'bad' : x));
      setWire((x) => (x === 'run' ? 'bad' : x));
      setErr((e as Error).message);
    });
  }, [installed, server]);
  return { inst, preset, pack, zip, zipSent, wire, steps, err };
}

function InstallProgress({ server, onClose }: { server: Created; onClose: () => void }) {
  const st = useQuery({
    queryKey: ['admin', 'server', server.uuid, 'install'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/servers/{server}', { params: { path: { server: server.uuid } } } as never),
      ).then((r) => (r as { server: { status: string | null } }).server.status),
    refetchInterval: (q) => (q.state.data === 'installing' || q.state.data === undefined ? 3000 : false),
  });
  const failed = st.data === 'install_failed';
  const installed = st.data === null;
  const after = useAfterInstall(server, installed);
  const f = server.first;
  const px = server.proxy;
  const phases: Phase[] = [
    { title: 'Server created', sub: `${server.name} on ${server.nodeName}`, st: 'ok' },
    {
      title: failed ? 'Install failed' : 'Server set up',
      sub: failed
        ? 'Open it to read the install log and try again'
        : installed
          ? 'Egg install finished'
          : 'Running the egg’s installer',
      st: failed ? 'bad' : installed ? 'ok' : 'run',
    },
    ...(server.upload
      ? [
          {
            title: `${server.upload.name} unpacked`,
            sub:
              after.zip === 'run' && after.zipSent !== null && after.zipSent < 100
                ? `Uploading, ${after.zipSent}%`
                : 'Your modpack zip, in the first instance',
            st: after.zip,
          } satisfies Phase,
        ]
      : []),
    ...(f
      ? [
          {
            title: `${f.name} ${f.version} installed`,
            sub: 'First instance, from MCJars',
            st: after.inst,
          } satisfies Phase,
        ]
      : []),
    ...(server.preset
      ? [
          {
            title: `${server.preset.name} applied`,
            sub: 'Plugins, settings and world',
            st: after.preset,
          } satisfies Phase,
        ]
      : []),
    ...(server.pack
      ? [
          {
            title: `${server.pack.title} installed`,
            sub: `Modpack ${server.pack.version_number}: its mods and configs`,
            st: after.pack,
          } satisfies Phase,
        ]
      : []),
    ...(px
      ? [
          {
            title: 'Network wired',
            sub: `${px.backends.length + px.outside.length} server${px.backends.length + px.outside.length === 1 ? '' : 's'}, ${px.forwarding} forwarding`,
            st: after.wire,
          } satisfies Phase,
        ]
      : []),
  ];
  const at = phases.findIndex((p) => p.st !== 'ok');
  const done = at === -1;
  const bad = phases.some((p) => p.st === 'bad');
  return (
    <div className="anim-step grid gap-5">
      <p className="sr-only" aria-live="polite">
        {done
          ? 'All done.'
          : phases
              .map(
                (p) =>
                  `${p.title}: ${p.st === 'ok' ? 'done' : p.st === 'run' ? 'working' : p.st === 'bad' ? 'failed' : 'waiting'}`,
              )
              .join('. ')}
      </p>
      <Stepper value={done ? phases.length + 1 : at + 1} orientation="vertical" aria-hidden="true">
        <StepperNav>
          {phases.map((p, i) => (
            <StepperItem
              key={p.title}
              step={i + 1}
              loading={p.st === 'run'}
              className="relative items-start not-last:flex-1"
            >
              <StepperTrigger className="items-start gap-3 pb-5" tabIndex={-1}>
                <StepperIndicator
                  className={cn(
                    'data-[state=inactive]:bg-muted data-[state=completed]:bg-success data-[state=completed]:text-background size-6 transition-colors duration-200',
                    p.st === 'bad' && 'bg-[var(--bad)]! text-background',
                  )}
                >
                  {p.st === 'run' ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : p.st === 'ok' ? (
                    <Check className="size-3.5" />
                  ) : p.st === 'bad' ? (
                    <X className="size-3.5" />
                  ) : (
                    i + 1
                  )}
                </StepperIndicator>
                <div className="mt-0.5 text-left">
                  <StepperTitle>{p.title}</StepperTitle>
                  <StepperDescription className="text-xs">
                    {p.st === 'wait' ? 'Waiting' : p.sub}
                  </StepperDescription>
                </div>
              </StepperTrigger>
              {i < phases.length - 1 ? (
                <StepperSeparator className="group-data-[state=completed]/step:bg-success absolute inset-y-0 top-7 left-3 -order-1 m-0 -translate-x-1/2 group-data-[orientation=vertical]/stepper-nav:h-[calc(100%-2rem)]" />
              ) : null}
            </StepperItem>
          ))}
        </StepperNav>
      </Stepper>
      {after.steps.length ? (
        <ul className="grid gap-1 rounded-md border p-3 text-xs" aria-label="Network wiring">
          {after.steps.map((s) => (
            <li key={s.name} className="anim-step flex items-start gap-2">
              {s.state === 'run' ? (
                <Loader2 className="text-muted-foreground mt-0.5 size-3.5 shrink-0 animate-spin" />
              ) : s.state === 'ok' ? (
                <Check className="text-success mt-0.5 size-3.5 shrink-0" />
              ) : s.state === 'skip' ? (
                <CircleAlert className="text-warning mt-0.5 size-3.5 shrink-0" />
              ) : (
                <X className="text-[var(--bad)] mt-0.5 size-3.5 shrink-0" />
              )}
              <span className="min-w-0">
                <span className="font-medium">{s.name}</span>{' '}
                <span className="text-muted-foreground">· {s.note}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center gap-2 rounded-md border px-3 py-2.5 text-sm">
        {done ? (
          <Check className="text-success size-4 shrink-0" />
        ) : (
          <CircleAlert
            className={cn('size-4 shrink-0', bad ? 'text-[var(--bad)]' : 'text-muted-foreground')}
          />
        )}
        <span className={done ? '' : 'text-muted-foreground'}>
          {bad && after.err
            ? after.err
            : done
              ? `${server.name} is ready. It stays stopped until its owner starts it.`
              : server.first
                ? 'Working. Closing now would stop the steps after the server’s own install.'
                : 'You can close this; the install keeps going on the node.'}
        </span>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button asChild>
          <Link
            to="/manage/servers/$id"
            params={{ id: server.uuid }}
            onClick={onClose}
            className="no-underline"
          >
            Open server <ExternalLink />
          </Link>
        </Button>
      </div>
    </div>
  );
}

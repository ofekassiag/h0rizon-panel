// Admin › Egg configurations › New / Edit, as a Dialog. Covers the parts people change most: name, description,
// order, who it applies to (every server, or a list of eggs, nests, nodes or locations), custom startup commands,
// firewall and private network (Inherit / On / Off: `null` leaves an earlier rule's value, merge in
// shared/src/models/egg_configuration.rs) and owners picking their own ports (config_allocations.user_self_assign).
// Combined and/or/not rules ("Applies to › Combined"), port deployment and the page order are edited as JSON
// (no DS screen for them; like an egg's config-file parsers). [Verified: openapi 1.2.9 POST
// /api/admin/egg-configurations → {egg_configuration}, PATCH/DELETE …/{egg_configuration}; EggConfigurationMatcher,
// EggConfigAllocationsUserSelfAssign / Deployment, RouteOrderItem. PATCH config_* are double options
// (shared/src/models/egg_configuration.rs): absent keeps, null removes, so the page order goes only when changed.]
import { api, unwrap } from '@h0/core/api/client';
import {
  Button,
  Checkbox,
  Field,
  Input,
  RichDialog,
  Segmented,
  Skeleton,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { all } from './api';
import { describeMatcher, type Matcher } from './EggConfigs';

export interface EggConfig {
  uuid: string;
  name: string;
  description?: string | null;
  order: number;
  matcher: Matcher;
  config_allocations?: {
    user_self_assign?: {
      enabled: boolean;
      require_primary_allocation: boolean;
      start_port: number;
      end_port: number;
    };
    deployment?: unknown;
  } | null;
  config_startup?: { allow_custom_startup_command: boolean } | null;
  config_routes?: object | null;
  config_features?: { firewall?: boolean | null; private_network?: boolean | null } | null;
}

type Scope = 'all' | 'eggs' | 'nests' | 'nodes' | 'locations' | 'custom';
type Tri = 'inherit' | 'on' | 'off';
const tri = (v: boolean | null | undefined): Tri => (v == null ? 'inherit' : v ? 'on' : 'off');
const fromTri = (t: Tri) => (t === 'inherit' ? null : t === 'on');

/** A flat matcher (all, or one list) the form can edit; nested ones are left alone. */
export function flatScope(m: Matcher): { scope: Scope; ids: string[] } | null {
  if (m.type === 'all') return { scope: 'all', ids: [] };
  if (m.type === 'eggs') return { scope: 'eggs', ids: m.eggs };
  if (m.type === 'nests') return { scope: 'nests', ids: m.nests };
  if (m.type === 'nodes') return { scope: 'nodes', ids: m.nodes };
  if (m.type === 'locations') return { scope: 'locations', ids: m.locations };
  return null;
}
export function scopeMatcher(scope: Scope, ids: string[]): Matcher {
  if (scope === 'all') return { type: 'all' };
  return { type: scope, [scope]: ids } as Matcher;
}

const LEAVES = ['eggs', 'nests', 'nodes', 'locations'] as const;
/** Why a combined rule can't be saved, or null. */
export function matcherProblem(m: unknown, depth = 0): string | null {
  if (depth > 8) return 'The rule is nested too deep.';
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'Each rule is an object with a "type".';
  const r = m as Record<string, unknown>;
  if (r.type === 'all' || r.type === 'never') return null;
  if (r.type === 'and' || r.type === 'or') {
    if (!Array.isArray(r.matchers)) return `"${r.type}" needs a "matchers" list.`;
    for (const x of r.matchers) {
      const p = matcherProblem(x, depth + 1);
      if (p) return p;
    }
    return null;
  }
  if (r.type === 'not') return matcherProblem(r.matcher, depth + 1);
  const leaf = LEAVES.find((k) => k === r.type);
  if (leaf) {
    const ids = r[leaf];
    return Array.isArray(ids) && ids.every((x) => typeof x === 'string')
      ? null
      : `"${leaf}" needs a list of ids.`;
  }
  return `Unknown rule type ${JSON.stringify(r.type)} (all, never, and, or, not, eggs, nests, nodes, locations).`;
}
type Parsed = { ok: true; v: unknown } | { ok: false; err: string };
const parse = (t: string): Parsed => {
  if (!t.trim()) return { ok: true, v: null };
  try {
    return { ok: true, v: JSON.parse(t) };
  } catch (e) {
    return { ok: false, err: (e as Error).message };
  }
};
export function deploymentProblem(t: string): string | null {
  const p = parse(t);
  if (!p.ok) return p.err;
  if (p.v === null) return null;
  const d = p.v as Record<string, unknown>;
  if (!d || typeof d !== 'object' || Array.isArray(d))
    return 'An object: {"dedicated", "primary", "additional"}.';
  if (typeof d.dedicated !== 'boolean') return '"dedicated" must be true or false.';
  if (!Array.isArray(d.additional)) return '"additional" must be a list (it can be empty).';
  return null;
}
export function routesProblem(t: string): string | null {
  const p = parse(t);
  if (!p.ok) return p.err;
  if (p.v === null) return null;
  if (!Array.isArray(p.v)) return 'A list of route, divider or redirect items.';
  for (const it of p.v as Record<string, unknown>[])
    if (!it || !['route', 'divider', 'redirect'].includes(it.type as string))
      return 'Each item has "type": route, divider or redirect.';
  return null;
}
const pretty = (v: unknown) => (v == null ? '' : JSON.stringify(v, null, 2));

interface Form {
  name: string;
  description: string;
  order: string;
  scope: Scope;
  ids: string[];
  startup: Tri;
  firewall: Tri;
  privnet: Tri;
  self: boolean;
  selfStart: string;
  selfEnd: string;
  selfPrimary: boolean;
  /** the combined rule, as JSON (scope 'custom') */
  matcherJson: string;
  /** config_allocations.deployment, as JSON ('' = none) */
  deployJson: string;
  /** config_routes.order, as JSON ('' = none) */
  routesJson: string;
}
const fromConfig = (c: EggConfig | null): Form => {
  const f = c ? flatScope(c.matcher) : { scope: 'all' as Scope, ids: [] };
  const sa = c?.config_allocations?.user_self_assign;
  return {
    name: c?.name ?? '',
    description: c?.description ?? '',
    order: String(c?.order ?? 10),
    scope: f?.scope ?? 'custom',
    ids: f?.ids ?? [],
    matcherJson: pretty(c?.matcher ?? { type: 'and', matchers: [{ type: 'all' }] }),
    deployJson: pretty(c?.config_allocations?.deployment),
    routesJson: pretty((c?.config_routes as { order?: unknown } | null | undefined)?.order),
    startup: c?.config_startup ? (c.config_startup.allow_custom_startup_command ? 'on' : 'off') : 'inherit',
    firewall: tri(c?.config_features?.firewall),
    privnet: tri(c?.config_features?.private_network),
    self: !!sa?.enabled,
    selfStart: String(sa?.start_port ?? 25600),
    selfEnd: String(sa?.end_port ?? 25700),
    selfPrimary: sa?.require_primary_allocation ?? true,
  };
};

/** The request body; the page order is sent only when its JSON changed (absent keeps it). */
export function configBody(f: Form, c: EggConfig | null) {
  const deploy = parse(f.deployJson);
  const alloc = {
    ...(c?.config_allocations ?? {}),
    deployment: deploy.ok && deploy.v != null ? deploy.v : undefined,
  };
  if (alloc.deployment === undefined) delete alloc.deployment;
  const self = f.self
    ? {
        enabled: true,
        require_primary_allocation: f.selfPrimary,
        start_port: Number(f.selfStart) || 0,
        end_port: Number(f.selfEnd) || 0,
      }
    : undefined;
  const { user_self_assign: _, ...restAlloc } = alloc ?? {};
  const allocations = self
    ? { ...restAlloc, user_self_assign: self }
    : Object.keys(restAlloc).length
      ? restAlloc
      : null;
  const features =
    fromTri(f.firewall) === null && fromTri(f.privnet) === null
      ? null
      : { firewall: fromTri(f.firewall), private_network: fromTri(f.privnet) };
  return {
    name: f.name.trim(),
    description: f.description.trim() || null,
    order: Number(f.order) || 0,
    matcher: f.scope === 'custom' ? (JSON.parse(f.matcherJson) as Matcher) : scopeMatcher(f.scope, f.ids),
    config_allocations: allocations,
    config_startup: f.startup === 'inherit' ? null : { allow_custom_startup_command: f.startup === 'on' },
    config_features: features,
    ...(f.routesJson !== fromConfig(c).routesJson
      ? { config_routes: f.routesJson.trim() ? { order: JSON.parse(f.routesJson) } : null }
      : {}),
  };
}

function useTargets(scope: Scope, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'egg-config-targets', scope],
    enabled: enabled && scope !== 'all',
    queryFn: async (): Promise<{ id: string; name: string; sub?: string }[]> => {
      if (scope === 'nodes')
        return (await all<{ uuid: string; name: string }>('/api/admin/nodes', 'nodes')).map((n) => ({
          id: n.uuid,
          name: n.name,
        }));
      if (scope === 'locations')
        return (await all<{ uuid: string; name: string }>('/api/admin/locations', 'locations')).map((n) => ({
          id: n.uuid,
          name: n.name,
        }));
      const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
      if (scope === 'nests') return nests.map((n) => ({ id: n.uuid, name: n.name }));
      const lists = await Promise.all(
        nests.map((n) =>
          all<{ uuid: string; name: string }>(`/api/admin/nests/${n.uuid}/eggs`, 'eggs').then((l) =>
            l.map((e) => ({ id: e.uuid, name: e.name, sub: n.name })),
          ),
        ),
      );
      return lists.flat();
    },
  });
}

export function EggConfigDialog({
  config,
  open,
  onOpenChange,
}: {
  config: EggConfig | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(fromConfig(config));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(fromConfig(config));
  }, [open, config]);
  const nested = f.scope === 'custom';
  const [adv, setAdv] = useState(false);
  const targets = useTargets(f.scope, open && !nested);
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const badRange = f.self && (Number(f.selfStart) > Number(f.selfEnd) || !f.selfStart || !f.selfEnd);
  const mParsed = parse(f.matcherJson);
  const mErr = nested ? (mParsed.ok ? matcherProblem(mParsed.v) : mParsed.err) : null;
  const dErr = deploymentProblem(f.deployJson);
  const rErr = routesProblem(f.routesJson);
  const ok =
    f.name.trim() &&
    !badRange &&
    !mErr &&
    !dErr &&
    !rErr &&
    (nested || f.scope === 'all' || f.ids.length > 0);
  const json = (label: string, v: string, on: (t: string) => void, err: string | null, hint: string) => (
    <Field label={label} hint={hint} error={err ?? undefined}>
      {({ id }) => (
        <div className="cbk">
          <textarea
            id={id}
            className="h0-cfg"
            spellCheck={false}
            rows={6}
            value={v}
            onChange={(e) => on(e.target.value)}
          />
        </div>
      )}
    </Field>
  );
  const save = async () => {
    setBusy(true);
    try {
      const body = configBody(f, config);
      if (config)
        await unwrap(
          api.PATCH('/api/admin/egg-configurations/{egg_configuration}', {
            params: { path: { egg_configuration: config.uuid } },
            body: body as never,
          }),
        );
      else await unwrap(api.POST('/api/admin/egg-configurations', { body: body as never }));
      toast({ title: `${body.name} saved`, tone: 'ok' });
      onOpenChange(false);
      await qc.invalidateQueries({ queryKey: ['admin', 'egg-configurations'] });
    } catch (e) {
      toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const triRow = (
    label: string,
    hint: string,
    v: Tri,
    on: (t: Tri) => void,
    onLabel = 'On',
    offLabel = 'Off',
  ) => (
    <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
      <div className="fl2">
        <b>{label}</b>
        <small>{hint}</small>
      </div>
      <div className="ctl">
        <ToggleGroup
          label={label}
          outline
          small
          value={v}
          onChange={on}
          options={[
            { value: 'inherit', label: 'Inherit' },
            { value: 'on', label: onLabel },
            { value: 'off', label: offLabel },
          ]}
        />
      </div>
    </div>
  );
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon={config ? 'edit' : 'plus'}
      iconTone="neutral"
      title={config ? `Edit ${config.name}` : 'New egg configuration'}
      description="Rules apply from the lowest order up; a later rule overrides an earlier one. Inherit keeps the earlier value."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void save()}>
            {config ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 100px', gap: 12 }}>
        <Field label="Name">
          {({ id }) => <Input id={id} value={f.name} onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field label="Order">
          {({ id }) => (
            <Input
              id={id}
              mono
              inputMode="numeric"
              value={f.order}
              onChange={(e) => set({ order: e.target.value.replace(/[^\d-]/g, '') })}
            />
          )}
        </Field>
      </div>
      <Field label="Description" hint="Optional.">
        {({ id }) => (
          <Input id={id} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        )}
      </Field>
      <Field
        label="Applies to"
        hint={nested && mParsed.ok && !mErr ? describeMatcher(mParsed.v as Matcher) : undefined}
      >
        {() => (
          <Segmented
            label="Applies to"
            value={f.scope}
            onChange={(scope) =>
              set({
                scope,
                ids: [],
                // switching to Combined starts from what was picked
                ...(scope === 'custom' && f.scope !== 'custom'
                  ? {
                      matcherJson: pretty({
                        type: 'and',
                        matchers: [scopeMatcher(f.scope as Exclude<Scope, 'custom'>, f.ids)],
                      }),
                    }
                  : {}),
              })
            }
            options={[
              { value: 'all', label: 'All servers' },
              { value: 'eggs', label: 'Eggs' },
              { value: 'nests', label: 'Nests' },
              { value: 'nodes', label: 'Nodes' },
              { value: 'locations', label: 'Locations' },
              { value: 'custom', label: 'Combined' },
            ]}
          />
        )}
      </Field>
      {nested
        ? json(
            'Combined rule',
            f.matcherJson,
            (matcherJson) => set({ matcherJson }),
            mErr,
            'and / or take "matchers": [...], not takes "matcher"; eggs, nests, nodes and locations take a list of ids.',
          )
        : null}
      {!nested && f.scope !== 'all' ? (
        targets.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : (
          <div className="lst" style={{ maxHeight: 200, overflow: 'auto' }}>
            {(targets.data ?? []).map((t) => (
              // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
              <label className="pick-r" key={t.id}>
                <Checkbox
                  label={t.name}
                  checked={f.ids.includes(t.id)}
                  onChange={(on) => set({ ids: on ? [...f.ids, t.id] : f.ids.filter((x) => x !== t.id) })}
                />
                <div className="grow">
                  <b>{t.name}</b>
                  {t.sub ? <small>{t.sub}</small> : null}
                </div>
              </label>
            ))}
          </div>
        )
      ) : null}
      {triRow(
        'Custom startup command',
        'Owners may change the command their server starts with.',
        f.startup,
        (startup) => set({ startup }),
        'Allow',
        'Block',
      )}
      {triRow('Firewall', 'Owners can set firewall rules for their server.', f.firewall, (firewall) =>
        set({ firewall }),
      )}
      {triRow('Private network', 'Servers can reach each other on a private network.', f.privnet, (privnet) =>
        set({ privnet }),
      )}
      <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
        <div className="fl2">
          <b>Owners pick their own ports</b>
          <small>From a range on the node.</small>
        </div>
        <div className="ctl">
          <Switch label="Owners pick their own ports" checked={f.self} onChange={(self) => set({ self })} />
        </div>
      </div>
      {f.self ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <Field label="From port" error={badRange ? 'The range runs backwards.' : undefined}>
            {({ id }) => (
              <Input
                id={id}
                mono
                inputMode="numeric"
                value={f.selfStart}
                onChange={(e) => set({ selfStart: e.target.value.replace(/\D/g, '') })}
              />
            )}
          </Field>
          <Field label="To port">
            {({ id }) => (
              <Input
                id={id}
                mono
                inputMode="numeric"
                value={f.selfEnd}
                onChange={(e) => set({ selfEnd: e.target.value.replace(/\D/g, '') })}
              />
            )}
          </Field>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside */}
          <label className="ckf" style={{ paddingBottom: 8 }}>
            <Checkbox
              label="Needs a primary port first"
              checked={f.selfPrimary}
              onChange={(selfPrimary) => set({ selfPrimary })}
            />
            <span>Needs a primary first</span>
          </label>
        </div>
      ) : null}
      <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
        <div className="fl2">
          <b>Port deployment and page order</b>
          <small>
            {f.deployJson.trim() || f.routesJson.trim() ? 'Set on this configuration.' : 'Not set.'} Edited as
            JSON.
          </small>
        </div>
        <div className="ctl">
          <Switch label="Show port deployment and page order" checked={adv} onChange={setAdv} />
        </div>
      </div>
      {adv ? (
        <>
          {json(
            'Port deployment',
            f.deployJson,
            (deployJson) => set({ deployJson }),
            dErr,
            'Ports given at create time: {"dedicated", "primary": {"start_port", "end_port"}, "additional": [...]}. Empty for none.',
          )}
          {json(
            'Page order',
            f.routesJson,
            (routesJson) => set({ routesJson }),
            rErr,
            'The server sidebar: a list of {"type": "route", "path"}, dividers and redirects. Empty for the default.',
          )}
        </>
      ) : null}
    </RichDialog>
  );
}

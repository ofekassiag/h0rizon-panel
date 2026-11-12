import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { usePublicSettings } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import {
  cidrError,
  describeRule,
  type FirewallRule,
  formatPorts,
  isCatchAll,
  type Protocol,
  parsePorts,
  parseRuleset,
  shadowed,
  unallocatedPorts,
} from '@/lib/firewall';
import { can } from '@/lib/permissions';
import { redactLine, useRedact } from '@/lib/redact';
import { toast, toastError } from '@/stores/toast';

const key = (id: string) => ['server', id, 'firewall'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

function RuleEditor({
  initial,
  maxSources,
  onCancel,
  onSave,
}: {
  initial: FirewallRule | null;
  maxSources: number;
  onCancel: () => void;
  onSave: (r: FirewallRule) => void;
}) {
  const [action, setAction] = useState<'allow' | 'deny'>(initial?.action ?? 'allow');
  const [protocols, setProtocols] = useState<Protocol[]>(initial?.protocols ?? []);
  const [sources, setSources] = useState((initial?.sources ?? []).join('\n'));
  const [file, setFile] = useState(initial?.source_file ?? '');
  const [ports, setPorts] = useState(formatPorts(initial?.ports));
  const srcList = sources
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const srcErr =
    srcList.map(cidrError).find(Boolean) ??
    (srcList.length > maxSources ? `At most ${maxSources} sources per rule.` : null);
  const parsed = parsePorts(ports);
  const portErr = typeof parsed === 'string' ? parsed : null;
  const fileErr = file.split('/').includes('..') ? 'The path cannot leave the server directory.' : null;
  const toggle = (p: Protocol) =>
    setProtocols((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  return (
    <section
      className="card"
      aria-label={initial ? 'Edit firewall rule' : 'Add firewall rule'}
      style={{ marginBottom: 12 }}
    >
      <h3 style={{ marginTop: 0 }}>{initial ? 'Edit rule' : 'Add rule'}</h3>
      <p className="mute" style={{ marginTop: 0 }}>
        Empty fields match everything.
      </p>
      <div className="lst">
        <div className="lr">
          <b className="grow">Action</b>
          <div className="seg" role="radiogroup" aria-label="Action">
            {(['allow', 'deny'] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={action === a}
                className={action === a ? 'on' : ''}
                onClick={() => setAction(a)}
              >
                {a === 'allow' ? 'Allow' : 'Deny'}
              </button>
            ))}
          </div>
        </div>
        <div className="lr">
          <div className="grow">
            <b>Protocols</b>
            <small>None ticked = TCP and UDP.</small>
          </div>
          {(['tcp', 'udp'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="checkbox"
              aria-checked={protocols.includes(p)}
              className="swb"
              onClick={() => toggle(p)}
            >
              <span className={protocols.includes(p) ? 'cb on' : 'cb'} /> {p.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="lr" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            <b>Sources</b>
            <small>
              IP addresses or networks, one per line (e.g. 203.0.113.4, 10.0.0.0/8). Empty = any source.
            </small>
            {srcErr ? <span className="bad">{srcErr}</span> : null}
          </div>
          <textarea
            className="inp mono"
            style={{ width: 260 }}
            rows={3}
            aria-label="Sources"
            value={sources}
            spellCheck={false}
            onChange={(e) => setSources(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Source file</b>
            <small>
              Optional file in the server folder with one address per line (# comments). The node reloads it
              within seconds.
            </small>
            {fileErr ? <span className="bad">{fileErr}</span> : null}
          </div>
          <input
            className="inp prin mono"
            style={{ width: 260, textAlign: 'left' }}
            aria-label="Source file"
            placeholder="firewall/allowed.txt"
            value={file}
            maxLength={512}
            onChange={(e) => setFile(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Ports</b>
            <small>Allocation ports, ranges allowed (25565, 25570-25575). Empty = all allocations.</small>
            {portErr ? <span className="bad">{portErr}</span> : null}
          </div>
          <input
            className="inp prin mono"
            style={{ width: 260, textAlign: 'left' }}
            aria-label="Ports"
            placeholder="All allocations"
            value={ports}
            onChange={(e) => setPorts(e.target.value)}
          />
        </div>
      </div>
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!!srcErr || !!portErr || !!fileErr}
          onClick={() =>
            onSave({
              action,
              protocols,
              sources: srcList,
              ports: Array.isArray(parsed) ? parsed : null,
              source_file: file.trim() || null,
            })
          }
        >
          {initial ? 'Update rule' : 'Add rule'}
        </button>
      </div>
    </section>
  );
}

export function Firewall({ server }: { server: ApiServer }) {
  const redact = useRedact((x) => x.on);
  const id = server.uuid;
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const maxRules = settings.data?.server?.max_firewall_rule_count ?? 100;
  const maxSources = settings.data?.server?.max_firewall_rule_source_count ?? 50;
  const canEdit = can(server, 'firewall.update');
  const fw = useQuery({
    queryKey: key(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/firewall', { params: { path: { server: id } } })),
    retry: false,
  });
  const [rules, setRules] = useState<FirewallRule[]>([]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = JSON.stringify((fw.data?.rules ?? []) as FirewallRule[]);
  useEffect(() => setRules(JSON.parse(saved)), [saved]);
  const dirty = JSON.stringify(rules) !== saved;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Discard firewall changes?',
      message: 'Nothing is applied until you save.',
      confirmLabel: 'Discard',
      danger: true,
    }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  if (fw.isPending) return <Skeleton h={160} r={14} />;
  if (fw.error)
    return fw.error instanceof ApiError && fw.error.status === 417 ? (
      <EmptyState>The firewall is switched off for this server by an administrator.</EmptyState>
    ) : (
      <ErrorState error={fw.error} onRetry={() => fw.refetch()} />
    );

  const allocated = fw.data.allocation_ports ?? [];
  const shadow = shadowed(rules);
  const unalloc = unallocatedPorts(rules, allocated);
  const endsWithDeny =
    rules.length > 0 &&
    isCatchAll(rules[rules.length - 1] as FirewallRule) &&
    rules[rules.length - 1]?.action === 'deny';
  const move = (i: number, d: -1 | 1) => {
    const n = [...rules];
    [n[i], n[i + d]] = [n[i + d] as FirewallRule, n[i] as FirewallRule];
    setRules(n);
  };
  const save = async () => {
    setSaving(true);
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/firewall', {
          params: { path: { server: id } },
          body: { rules } as never,
        }),
      );
      toast('Firewall saved');
      await qc.invalidateQueries({ queryKey: key(id) });
    } catch (e) {
      toastError(errMsg(e, 'Saving the firewall failed'));
    } finally {
      setSaving(false);
    }
  };
  const exportRules = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(rules, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `firewall-${server.uuid_short}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importFile = async (f: File) => {
    try {
      const parsed = parseRuleset(JSON.parse(await f.text()));
      if (typeof parsed === 'string') return toastError(parsed);
      if (parsed.length > maxRules)
        return toastError(`That file has ${parsed.length} rules; this server allows ${maxRules}.`);
      if (parsed.some((r) => (r.sources?.length ?? 0) > maxSources))
        return toastError(`A rule lists more than ${maxSources} sources.`);
      if (
        dirty &&
        !(await confirmDialog({
          title: 'Replace unsaved rules?',
          message: 'Importing replaces every rule on the page.',
          confirmLabel: 'Replace',
          danger: true,
        }))
      )
        return;
      setRules(parsed);
      toast('Firewall rules imported. Review them and save to apply them.');
    } catch {
      toastError('Only .json rulesets can be imported here.');
    }
  };

  return (
    <section aria-label="Firewall">
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          Controls who can reach this server's ports. Rules run top to bottom; the first match decides.
        </p>
        <button type="button" className="pbtn ol" disabled={!rules.length} onClick={exportRules}>
          <Icon name="download" size={14} /> Export
        </button>
        {canEdit ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label="Import firewall rules"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="pbtn ol"
              disabled={editing !== null}
              onClick={() => fileRef.current?.click()}
            >
              <Icon name="upload" size={14} /> Import
            </button>
            <button
              type="button"
              className="pbtn ol"
              disabled={!dirty || saving || editing !== null}
              onClick={() => setRules(JSON.parse(saved))}
            >
              Discard
            </button>
            <button type="button" className="pbtn wh" disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        ) : null}
      </div>

      {fw.data.supported === false ? (
        <div className="card ck2 wn" role="alert">
          <Icon name="x" />
          <span>
            This node will not enforce firewall rules. Rules are saved but have no effect, and the server may
            refuse to start while any are configured.
          </span>
        </div>
      ) : null}
      {dirty ? (
        <div className="card ck2" role="status">
          <Icon name="bell" />
          <span>You have unsaved changes. Nothing is applied until you save.</span>
        </div>
      ) : null}

      {editing === 'new' || typeof editing === 'number' ? (
        <RuleEditor
          key={String(editing)}
          initial={typeof editing === 'number' ? (rules[editing] ?? null) : null}
          maxSources={maxSources}
          onCancel={() => setEditing(null)}
          onSave={(r) => {
            setRules(
              typeof editing === 'number' ? rules.map((x, i) => (i === editing ? r : x)) : [...rules, r],
            );
            setEditing(null);
          }}
        />
      ) : null}

      {!rules.length ? (
        <EmptyState>
          Every connection to this server's ports is allowed. Add a rule to start restricting who can reach
          it.
        </EmptyState>
      ) : (
        <ol className="lst" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {rules.map((r, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rules have no ids; order is the identity
            <li key={i} className="lr">
              <span className="mono mute" style={{ minWidth: 22 }}>
                {i + 1}
              </span>
              <span className="chip">{r.action === 'allow' ? 'Allow' : 'Deny'}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <span>{redact ? redactLine(describeRule(r)) : describeRule(r)}</span>
                {shadow.includes(i) ? (
                  <small style={{ color: 'var(--warn)', display: 'block' }}>
                    Rule {i + 1} can never match: an earlier rule already covers everything.
                  </small>
                ) : null}
              </div>
              {canEdit ? (
                <Menu
                  label={`Actions for rule ${i + 1}`}
                  placement="bottom-end"
                  trigger={(pp) => (
                    <button type="button" className="ib" aria-label={`Actions for rule ${i + 1}`} {...pp}>
                      <Icon name="dots" />
                    </button>
                  )}
                  entries={[
                    // The editor tracks its rule by position, so nothing may reorder the list while it's open.
                    {
                      type: 'item',
                      label: 'Edit',
                      disabled: editing !== null,
                      onSelect: () => setEditing(i),
                    },
                    {
                      type: 'item',
                      label: 'Move up',
                      disabled: i === 0 || editing !== null,
                      onSelect: () => move(i, -1),
                    },
                    {
                      type: 'item',
                      label: 'Move down',
                      disabled: i === rules.length - 1 || editing !== null,
                      onSelect: () => move(i, 1),
                    },
                    { type: 'sep' },
                    {
                      type: 'item',
                      label: 'Remove',
                      danger: true,
                      disabled: editing !== null,
                      onSelect: () => setRules(rules.filter((_, j) => j !== i)),
                    },
                  ]}
                />
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {rules.length && !endsWithDeny ? (
        <div className="card ck2" style={{ marginTop: 10 }}>
          <Icon name="bulb" />
          <span className="grow">
            Traffic that matches none of these rules is <b>allowed</b>. Add a final deny rule to make this a
            default-deny firewall.
          </span>
          {canEdit ? (
            <button
              type="button"
              className="pbtn ol"
              disabled={rules.length >= maxRules || editing !== null}
              onClick={() =>
                setRules([
                  ...rules,
                  { action: 'deny', protocols: [], sources: [], ports: null, source_file: null },
                ])
              }
            >
              Deny everything else
            </button>
          ) : null}
        </div>
      ) : null}
      {unalloc.length ? (
        <p className="cap" style={{ color: 'var(--warn)' }}>
          Ports {formatPorts(unalloc)} aren't allocated to this server; the node ignores them until they are.
        </p>
      ) : null}
      {canEdit ? (
        <div className="hdr" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="pbtn wh"
            disabled={editing !== null || rules.length >= maxRules}
            onClick={() => setEditing('new')}
          >
            <Icon name="plus" size={14} /> Add rule
          </button>
          <small className="mute">
            {rules.length} of {maxRules} rules
          </small>
        </div>
      ) : null}
      <p className="cap">
        Rules filter traffic reaching this server from elsewhere. Connections opened by the node itself are
        not filtered.
      </p>
    </section>
  );
}

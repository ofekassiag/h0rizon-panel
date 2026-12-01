// Install one marketplace item (design system InstallDialog). The verdict is the engine's plan for the chosen
// target (S/plan: blocked, incompatible, warnings, items with their required_by); Install starts the plan as a job
// (S/jobs, the engine takes a restore point first) and follows it to the end. A world is added as a new folder (its
// name optional) or replaces the current world: the engine then takes a backup, sets the old world aside in the
// restore point, and wants the target's name typed and the server stopped (extension engine/service.rs confirm_gate,
// engine/plan.rs world_ops).
import type { ProviderId } from '@h0/core/market';
import type { CategoryId } from '@h0/core/marketCatalog';
import { compactNumber } from '@h0/core/marketCatalog';
import type { MarketTarget } from '@h0/core/marketCompat';
import { getJob, isFinal, type Plan, planInstall, startJob } from '@h0/core/marketEngine';
import type { Mention } from '@h0/core/requirements';
import { Button, Checkbox, Field, Icon, Input, Menu, RichDialog, ToggleGroup, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { checkKey, rememberCheck } from './checked';
import { targetLabel, useMarketTarget } from './target';

export interface InstallItem {
  provider: ProviderId;
  project_id: string;
  title: string;
  category: CategoryId;
  author?: string;
  downloads?: number;
  version_id?: string | null;
  icon?: string | null;
  /** Names the description says it needs (a hint from the text, see core/requirements). */
  mentions?: Mention[];
}

/** Plan warnings about something the user has to get themselves (not on the provider, or only worth having). */
const NOTE_CODES = new Set(['external_dependency', 'known_dependency']);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The extension's `valid_world_name` (engine/paths.rs): letters, digits, space, _ - . (at most 64, no leading dot). */
export const validWorldName = (s: string) =>
  s.length > 0 && s.length <= 64 && s.trim() === s && !s.startsWith('.') && /^[A-Za-z0-9_. -]+$/.test(s);

export function InstallDialog({ item, onClose }: { item: InstallItem | null; onClose: () => void }) {
  const qc = useQueryClient();
  const t = useMarketTarget();
  const [opt, setOpt] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [wmode, setWmode] = useState<'new' | 'replace'>('new');
  const [wname, setWname] = useState('');
  const [typed, setTyped] = useState('');
  // the plan inspects the world archive: ask again only once the name stops changing
  const [wnameAsked, setWnameAsked] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setWnameAsked(wname), 500);
    return () => clearTimeout(h);
  }, [wname]);
  const world = item?.category === 'world';
  const nameBad = world && wmode === 'new' && wname !== '' && !validWorldName(wname);
  const worldOpts = world
    ? wmode === 'replace'
      ? { replace_world: true }
      : validWorldName(wnameAsked)
        ? { world_name: wnameAsked }
        : {}
    : {};
  const target = t.target;
  const plan = useQuery({
    queryKey: [
      'market',
      'plan',
      target?.server,
      target?.instance,
      item?.provider,
      item?.project_id,
      item?.version_id,
      opt.join(','),
      JSON.stringify(worldOpts),
    ],
    queryFn: () =>
      planInstall(
        target?.server ?? '',
        target?.instance ?? null,
        [
          {
            category: item?.category ?? 'plugin',
            provider: item?.provider ?? 'modrinth',
            project_id: item?.project_id ?? '',
            version_id: item?.version_id ?? null,
          },
        ],
        { include_optional: opt, ...worldOpts },
      ),
    enabled: !!item && !!target,
    retry: false,
    staleTime: 30_000,
    // a running server can't have its world replaced: look again until it's stopped
    refetchInterval: (q) =>
      q.state.data?.warnings.some((w) => w.code === 'server_running') && worldOpts.replace_world
        ? 5000
        : false,
  });
  const p: Plan | null | undefined = plan.data;
  const main = p?.items.find((i) => i.project_id === item?.project_id) ?? p?.items[0];
  const deps = (p?.items ?? []).filter((i) => i !== main);
  // the engine refuses to swap a world while the server runs (confirm_gate); this dialog has no "apply at restart"
  const running = !!worldOpts.replace_world && !!p?.warnings.some((w) => w.code === 'server_running');
  const verdict = running
    ? {
        tone: 'bad',
        title: 'Stop the server first',
        text: 'The world can only be replaced while the server is stopped. This checks again on its own.',
      }
    : verdictOf(p, plan.error as Error | null, !!target, deps.length);
  // the verdict already prints plain warnings; these notes need their own place when it shows something else
  const notes = (p?.warnings ?? []).filter((w) => NOTE_CODES.has(w.code));
  const showNotes = notes.length > 0 && verdict.title !== 'Compatible, with a note';
  const planned = new Set((p?.items ?? []).map((i) => (i.title ?? '').toLowerCase()));
  const mentioned = (item?.mentions ?? []).filter(
    (m) =>
      !planned.has(m.name.toLowerCase()) &&
      !notes.some((w) => w.text.toLowerCase().includes(m.name.toLowerCase())),
  );
  const ck = item ? checkKey(item.project_id, target) : null;
  // the engine's answer is what the cards show from now on
  useEffect(() => {
    if (!p) return;
    if (p.blocked || p.incompatible?.length) rememberCheck(ck, 'no');
    else rememberCheck(ck, 'ok');
  }, [p, ck]);
  const close = () => {
    setOpt([]);
    setWmode('new');
    setWname('');
    setWnameAsked('');
    setTyped('');
    onClose();
  };
  const targetName = p?.target.name ?? '';
  const replacing = world && wmode === 'replace';
  const confirmed = !replacing || (!!targetName && typed.trim() === targetName.trim());
  const install = async () => {
    if (!p || !target) return;
    setBusy(true);
    try {
      let job = await startJob(
        target.server,
        p,
        replacing ? { accept_destructive: true, typed: typed.trim() } : { accept_destructive: false },
      );
      if (!job) throw new Error('This server’s marketplace engine is missing.');
      close();
      toast({ title: `Installing ${item?.title}…`, tone: 'working' });
      const end = Date.now() + 10 * 60_000;
      while (!isFinal(job.state) && Date.now() < end) {
        await sleep(1500);
        job = (await getJob(target.server, job.id)) ?? job;
      }
      if (job.state !== 'succeeded') {
        rememberCheck(ck, 'no');
        throw new Error(
          typeof job.error === 'string' ? job.error : (job.error?.message ?? `It ended as ${job.state}.`),
        );
      }
      toast({
        title: `${item?.title} installed`,
        description: p.summary.needs_restart ? 'Restart the server to load it.' : undefined,
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: ['server', target.server, 'content'] });
      // recommendations leave out what is installed (D-045)
      void qc.invalidateQueries({ queryKey: ['market', 'recommendations', target.server] });
    } catch (e) {
      toast({ title: 'Install failed', description: (e as Error)?.message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const n = 1 + deps.length;
  return (
    <RichDialog
      open={!!item}
      onOpenChange={(o) => !o && close()}
      title={`Install ${item?.title ?? ''}`}
      description={[
        main?.version_number ? `v${main.version_number}` : null,
        item?.category,
        item ? `from ${PROVIDER[item.provider]}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      meta={
        <>
          {item?.downloads != null ? (
            <span>
              <Icon name="download" size={12} />
              {compactNumber(item.downloads)}
            </span>
          ) : null}
          {item?.author ? <span>by {item.author}</span> : null}
        </>
      }
      size="sm"
      footerStart={
        <>
          <span className="keys">
            <kbd>Enter</kbd>Install
          </span>
          <span className="keys">
            <kbd>Esc</kbd>Cancel
          </span>
        </>
      }
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={
              !p ||
              !!p.blocked ||
              verdict.tone === 'bad' ||
              plan.isFetching ||
              nameBad ||
              !confirmed ||
              running ||
              (world && wmode === 'new' && wname !== wnameAsked)
            }
            onClick={() => void install()}
          >
            {replacing ? 'Replace world' : n > 1 ? `Install ${n} items` : 'Install'}
          </Button>
        </>
      }
    >
      <div className="fl">
        <span className="h0-lbl">Install into</span>
        <Menu
          align="start"
          trigger={
            <button type="button" className="ddb" aria-label={`Install into ${targetLabel(target)}. Change`}>
              <span>
                {target
                  ? target.instance
                    ? `${target.serverName} › ${target.name}`
                    : target.serverName
                  : t.loading
                    ? 'Loading…'
                    : 'No server you can install into'}{' '}
                {target?.software ? (
                  <span className="mute">› {targetLabel(target).split(' · ')[1]}</span>
                ) : null}
              </span>
              <Icon name="chev" size={14} />
            </button>
          }
          items={[
            ...t.servers.map((s) => ({
              kind: 'check' as const,
              label: s.name,
              checked: s.uuid_short === target?.server && !target?.instance,
              onCheckedChange: () => t.set({ server: s.uuid_short, instance: null }),
            })),
            ...(t.targets.some((x) => x.instance)
              ? [
                  { kind: 'separator' as const },
                  { kind: 'label' as const, label: `Instances on ${target?.serverName ?? ''}` },
                  ...t.targets
                    .filter((x): x is MarketTarget & { instance: string } => !!x.instance)
                    .map((x) => ({
                      kind: 'check' as const,
                      label: `${x.name}${x.active ? ' (running)' : ''}`,
                      checked: x.instance === target?.instance,
                      onCheckedChange: () => t.set({ server: x.server, instance: x.instance }),
                    })),
                ]
              : []),
          ]}
        />
      </div>
      {world ? (
        <>
          <div className="fl">
            <span className="h0-lbl">World</span>
            <ToggleGroup
              label="World"
              outline
              small
              value={wmode}
              onChange={(v) => {
                setWmode(v as 'new' | 'replace');
                setTyped('');
              }}
              options={[
                { value: 'new', label: 'Add as a new world' },
                { value: 'replace', label: 'Replace the current world' },
              ]}
            />
          </div>
          {wmode === 'new' ? (
            <Field
              label="Folder name"
              hint="Leave empty to name it after the download."
              error={nameBad ? 'Use letters, digits, spaces, _ - and . (at most 64).' : undefined}
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  invalid={invalid}
                  lead="globe"
                  placeholder="From the file name"
                  value={wname}
                  maxLength={64}
                  onChange={(e) => setWname(e.target.value)}
                />
              )}
            </Field>
          ) : (
            <Field
              label={targetName ? `Type ${targetName} to confirm` : 'Type the server’s name to confirm'}
              hint="A backup is taken first and the current world is kept in the restore point."
            >
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  value={typed}
                  autoComplete="off"
                  onChange={(e) => setTyped(e.target.value)}
                />
              )}
            </Field>
          )}
        </>
      ) : null}
      <div
        className={`ban ${verdict.tone === 'ok' ? 'ok' : verdict.tone === 'bad' ? 'bad' : 'wn'}`}
        role="status"
      >
        <Icon name={verdict.tone === 'ok' ? 'check' : verdict.tone === 'bad' ? 'x' : 'help'} size={16} />
        <div>
          <b>{verdict.title}</b>
          {verdict.text ? <div className="hint">{verdict.text}</div> : null}
        </div>
      </div>
      {deps.length || p?.optional?.length ? (
        <div className="lst">
          {deps.map((d) => (
            <div className="lr" key={d.project_id}>
              <Checkbox
                label={`Install ${d.title ?? d.project_id} too`}
                checked
                disabled
                onChange={() => {}}
              />
              <div className="grow">
                <b>{d.title ?? d.project_id}</b>
                <small>
                  {d.version_number} · {opt.includes(d.project_id) ? 'optional' : 'required'}
                </small>
              </div>
              <span className="cmp ok">
                <Icon name="check" size={13} />
                Compatible
              </span>
            </div>
          ))}
          {(p?.optional ?? [])
            .filter((o) => !deps.some((d) => d.project_id === o.project_id))
            .map((o) => (
              <div className="lr" key={o.project_id}>
                <Checkbox
                  label={`Also install ${o.project_id}`}
                  checked={opt.includes(o.project_id)}
                  onChange={(v) => setOpt(v ? [...opt, o.project_id] : opt.filter((x) => x !== o.project_id))}
                />
                <div className="grow">
                  <b>{o.project_id}</b>
                  <small>
                    optional, suggested by{' '}
                    {Array.isArray(o.required_by) ? o.required_by.join(', ') : String(o.required_by)}
                  </small>
                </div>
              </div>
            ))}
        </div>
      ) : null}
      {showNotes || mentioned.length ? (
        <div className="lst">
          {showNotes
            ? notes.map((w) => (
                <div className="lr" key={`${w.code}${w.text}`}>
                  <div className="grow">
                    <b>Get this yourself</b>
                    <small>{w.text}</small>
                  </div>
                </div>
              ))
            : null}
          {mentioned.map((m) => (
            <div className="lr" key={m.name}>
              <div className="grow">
                <b>{m.name}</b>
                <small>
                  {m.strength === 'needs'
                    ? 'The description says it is needed'
                    : 'The description recommends it'}
                  {m.url ? (
                    <>
                      {' · '}
                      <a className="lnk" href={m.url} target="_blank" rel="noopener noreferrer">
                        Open
                      </a>
                    </>
                  ) : null}
                </small>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </RichDialog>
  );
}

const PROVIDER: Record<ProviderId, string> = {
  modrinth: 'Modrinth',
  hangar: 'Hangar',
  curseforge: 'CurseForge',
  ftb: 'FTB',
  atlauncher: 'ATLauncher',
};

function verdictOf(p: Plan | null | undefined, err: Error | null, hasTarget: boolean, deps: number) {
  if (!hasTarget) return { tone: 'warn', title: 'Pick a server', text: 'Choose where to install it.' };
  if (err) return { tone: 'bad', title: 'Couldn’t check this item', text: err.message };
  if (p === undefined) return { tone: 'warn', title: 'Checking compatibility…', text: '' };
  if (p === null)
    return {
      tone: 'bad',
      title: 'The marketplace engine isn’t on this server',
      text: 'Ask an admin to update the H0rizon extension.',
    };
  if (p.blocked) return { tone: 'bad', title: 'Can’t install here', text: p.blocked.reason };
  const inc = p.incompatible?.[0];
  if (inc) return { tone: 'bad', title: 'Not compatible', text: inc.reasons.join(' ') };
  if (p.conflicts.length)
    return { tone: 'warn', title: 'Check the conflicts', text: p.conflicts.map((c) => c.text).join(' ') };
  if (deps)
    return {
      tone: 'warn',
      title: `Needs ${deps} ${deps === 1 ? 'dependency' : 'dependencies'}`,
      text: 'They’re installed with it.',
    };
  if (p.warnings.length)
    return { tone: 'warn', title: 'Compatible, with a note', text: p.warnings.map((w) => w.text).join(' ') };
  return {
    tone: 'ok',
    title: 'Compatible',
    text: p.summary.needs_restart ? 'Loads after the next restart.' : '',
  };
}

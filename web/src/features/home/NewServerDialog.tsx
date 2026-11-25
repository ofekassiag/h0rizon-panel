// New server for everyone who isn't an admin (design system NewServerDialog, owner 2026-11-17: one create-server
// wizard, the same as InstanceWizard): 1 Software (the shared step) → 2 Name and place → 3 Review. The extension's
// self-serve route creates the server on the plan the admin set (node, egg, limits; ADR 0005, quota-limited and
// idempotent); the chosen software waits in this browser and becomes the first instance when the setup finishes
// (`firstSetup.ts`, run by ServerLayout). Admins use the admin stepper (AdminCreateServer) instead, which shares the
// same software step.
import type { PresetCard } from '@h0/core/marketPresets';
import { Alert, Button, CheckField, cn, Icon, RichDialog, toast, useStepSlide } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { createServer, selfServeKey, useSelfServeQuota } from '@/api/h0rizon';
import { rememberFirst } from '@/features/instances/firstSetup';
import {
  PickColumn,
  SoftwareMain,
  SoftwareRail,
  useSoftwareChoice,
  WizardSteps,
} from '@/features/instances/SoftwareStep';

const OPEN_EVENT = 'h0:new-server';
/** Opens the New server dialog from anywhere (Home, the rail, File › New server…). */
export function openNewServer() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}
export function useNewServerOpener(onOpen: () => void) {
  const cb = useRef(onOpen);
  cb.current = onOpen;
  useEffect(() => {
    const h = () => cb.current();
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  }, []);
}

const gb = (mb: number) => (mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${mb} MB`);
/** Server names: 3–64 characters, no control characters (the extension's `clean_name`). */
export function nameError(n: string): string | null {
  const t = n.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this refuses
  if (/[\u0000-\u001f\u007f]/.test(t)) return 'Use letters, numbers, spaces and punctuation.';
  const len = [...t].length;
  if (len < 3) return 'At least 3 characters.';
  if (len > 64) return 'At most 64 characters.';
  return null;
}

export function NewServerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const quota = useSelfServeQuota(open);
  const q = quota.data;
  const [step, setStep] = useState(1);
  const slide = useStepSlide(step, open);
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [start, setStart] = useState(true);
  const [busy, setBusy] = useState(false);
  const key = useRef<string>('');
  const c = useSoftwareChoice(open, {
    onPreset: (p: PresetCard) => setName((n) => n || p.name.slice(0, 64)),
  });
  const full = !!q && q.used >= q.max_servers;
  const off = quota.isSuccess && (!q || !q.enabled);
  const last = !!q && q.used + 1 === q.max_servers;
  const err = nameError(name);

  const close = () => {
    setStep(1);
    setName('');
    setTouched(false);
    setStart(true);
    c.reset();
    key.current = '';
    onOpenChange(false);
  };
  const create = async () => {
    if (!c.mcType || !c.verObj) return;
    setBusy(true);
    // one key per attempt at this exact server, so a retry after a network failure can't make two (ADR 0005)
    if (!key.current) key.current = crypto.randomUUID();
    try {
      let r: { server: string; created: boolean };
      try {
        r = await createServer(name.trim(), key.current);
      } catch (e) {
        if ((e as { status?: number }).status) throw e;
        r = await createServer(name.trim(), key.current);
      }
      rememberFirst(r.server, {
        first: {
          type: c.mcType.id,
          slug: c.mcType.slug,
          name: c.mcType.name,
          version: c.verObj.id,
          java: c.verObj.java,
          build: c.buildObj?.id ?? null,
          buildName: c.buildObj?.name ?? null,
        },
        preset: c.fromPreset && c.preset ? { slug: c.preset.slug, name: c.preset.name } : null,
        start,
      });
      await qc.invalidateQueries({ queryKey: selfServeKey });
      await qc.invalidateQueries({ queryKey: ['servers'] });
      toast({
        title: `${name.trim()} is being set up`,
        description: 'It unlocks by itself in a few minutes.',
        tone: 'ok',
      });
      close();
      void nav({ to: '/servers/$id', params: { id: r.server.slice(0, 8) } });
    } catch (e) {
      const status = (e as { status?: number }).status;
      toast({
        title: 'Couldn’t create the server',
        description:
          status === 409 || status === 403 ? 'Your plan has no free server left.' : (e as Error).message,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  const next = () => {
    if (step === 1 && c.ready && !full) setStep(2);
    else if (step === 2) {
      setTouched(true);
      if (!err) setStep(3);
    } else if (step === 3) void create();
  };
  const plan = q?.plan;
  const sub =
    step === 1
      ? 'Pick what it runs. You name it on the next step.'
      : step === 2
        ? 'Name it and check where it runs.'
        : `Check it, then create.${q ? ` Uses ${q.used + 1} of ${q.max_servers} servers on your plan.` : ''}`;

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="New server"
      description={sub}
      icon="plus"
      iconTone="acc"
      size="xl"
      meta={
        q ? (
          <>
            <span>
              <Icon name="box" size={12} />
              Your plan · {gb(q.plan.memory_mb)} · {gb(q.plan.disk_mb)}
            </span>
            <span>
              {q.used} of {q.max_servers} {q.max_servers === 1 ? 'server' : 'servers'} used
            </span>
          </>
        ) : undefined
      }
      bodyClass="nw h0-p0"
      footerStart={
        <>
          <span className="hint">
            {full && step === 1 ? 'Your plan has no free server left.' : `Step ${step} of 3`}
          </span>
          <span className="keys">
            <kbd>Enter</kbd>
            {step === 3 ? 'Create' : 'Continue'}
          </span>
        </>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => (step === 1 ? close() : setStep(step - 1))}>
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={off || (step === 1 ? !c.ready || full : step === 2 ? touched && !!err : false)}
            onClick={next}
          >
            {step === 3 ? (busy ? 'Creating…' : 'Create server') : 'Continue'}
          </Button>
        </>
      }
    >
      {off ? (
        <div style={{ padding: 20 }}>
          <Alert tone="info" title="New servers are off on this panel">
            Ask an administrator to make one for you, or to turn on self-serve servers.
          </Alert>
        </div>
      ) : (
        // biome-ignore lint/a11y/noStaticElementInteractions: Enter continues, as the footer hint says
        <div
          className="iw"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
              e.preventDefault();
              next();
            }
          }}
        >
          {step === 1 ? <SoftwareRail c={c} /> : <PickColumn c={c} onChange={() => setStep(1)} />}
          <div className="iw-main">
            <WizardSteps labels={['Software', 'Name and place', 'Review']} step={step} />
            <div key={step} className={cn('h0-step', slide)}>
              {step === 1 ? (
                <SoftwareMain c={c} />
              ) : step === 2 ? (
                <>
                  <div className="fl">
                    <label htmlFor="nsn">Server name</label>
                    <input
                      id="nsn"
                      className="inp"
                      value={name}
                      maxLength={64}
                      // biome-ignore lint/a11y/noAutofocus: the step is about this one field
                      autoFocus
                      aria-invalid={touched && !!err}
                      onBlur={() => setTouched(true)}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Skyblock with friends"
                    />
                    <span
                      className={touched && err ? 'hint err' : 'hint'}
                      role={touched && err ? 'alert' : undefined}
                    >
                      {touched && err ? err : '3–64 characters. You can change it later.'}
                    </span>
                  </div>
                  <div className="fl" style={{ gap: 8 }}>
                    <span className="h0-lbl" id="nsl">
                      Location
                    </span>
                    <div className="nw-row3" role="radiogroup" aria-labelledby="nsl">
                      <button type="button" className="nw-loc" role="radio" aria-checked="true">
                        <b>Picked for you</b>
                        <small>
                          <span className="dot running" />
                          Where your administrator runs new servers
                        </small>
                      </button>
                    </div>
                  </div>
                  {plan ? (
                    <div className="fl">
                      <span className="h0-lbl">From your plan</span>
                      <dl className="sum" style={{ margin: 0 }}>
                        <div>
                          <dt>Memory</dt>
                          <dd>{gb(plan.memory_mb)}</dd>
                        </div>
                        <div>
                          <dt>Disk</dt>
                          <dd>{gb(plan.disk_mb)}</dd>
                        </div>
                        <div>
                          <dt>CPU</dt>
                          <dd>{plan.cpu_percent} %</dd>
                        </div>
                        <div>
                          <dt>Backups</dt>
                          <dd>
                            {plan.backups} {plan.backups === 1 ? 'slot' : 'slots'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : null}
                  <CheckField
                    card
                    title="Start it when the install finishes"
                    description="Otherwise it waits stopped until you press Start."
                    checked={start}
                    onChange={setStart}
                  />
                </>
              ) : (
                <>
                  <dl className="nw-rv">
                    <div>
                      <dt>Software</dt>
                      <dd>
                        {c.pickLine} · {c.buildLine}
                      </dd>
                      <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                        Edit
                      </Button>
                    </div>
                    {c.fromPreset && c.preset ? (
                      <div>
                        <dt>Preset</dt>
                        <dd>
                          {c.preset.name} · by {c.preset.publisher.name}
                        </dd>
                        <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                          Edit
                        </Button>
                      </div>
                    ) : null}
                    <div>
                      <dt>Name</dt>
                      <dd>{name.trim()}</dd>
                      <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                        Edit
                      </Button>
                    </div>
                    <div>
                      <dt>Resources</dt>
                      <dd>
                        {plan
                          ? `${gb(plan.memory_mb)} · ${gb(plan.disk_mb)} · ${plan.cpu_percent} % CPU · ${plan.backups} backups`
                          : '—'}
                      </dd>
                      <span />
                    </div>
                    <div>
                      <dt>When ready</dt>
                      <dd>{start ? 'Starts by itself' : 'Waits stopped'}</dd>
                      <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                        Edit
                      </Button>
                    </div>
                  </dl>
                  <div className="fl" style={{ gap: 6 }}>
                    <span className="h0-lbl">What happens next</span>
                    <div className="nw-q">
                      {[
                        'Make the server and reserve its address',
                        'Install the launcher (a few minutes; the server stays locked)',
                        `Download ${c.pickLine}`,
                        c.fromPreset && c.preset
                          ? `Add ${c.preset.name}’s add-ons, settings and world`
                          : null,
                        start ? 'Start it' : null,
                      ]
                        .filter(Boolean)
                        .map((t, k) => (
                          <div key={t}>
                            <span className="n">{k + 1}</span>
                            {t}
                          </div>
                        ))}
                    </div>
                  </div>
                  {last ? (
                    <Alert tone="info" title="This is the last server on your plan">
                      Ask an administrator if you need more.
                    </Alert>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </RichDialog>
  );
}

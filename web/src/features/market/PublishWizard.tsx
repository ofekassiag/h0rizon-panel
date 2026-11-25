// Publish a server (or one instance) as a marketplace preset: design system PresetPublishWizard (`.rdlg-xl`, `.split`
// body with a live `.card.mk2` preview in `.lp`, Steps + step content in `.rp`, `.rdlg-ft` with the step count).
// Extension routes [Verified: routes/presets.rs, market/presets/service.rs]: POST S/presets/capture
// {target, name, include_files, include_properties} → {manifest, secrets, unmatched}; POST C/presets {name, summary,
// body, tags, kind: 'preset', visibility, version, changelog, manifest} (201, a draft); POST C/presets/{id}/submit for
// public ones (then "Pending review"). Worlds aren't captured by the extension yet (DESIGN_GAPS).
import { type Capture, capturePreset, publishPreset } from '@h0/core/marketCatalog';
import {
  Alert,
  Button,
  Chip,
  cn,
  Field,
  Icon,
  Input,
  RichDialog,
  Segmented,
  Switch,
  useStepSlide,
} from '@h0/ds';
import { useState } from 'react';
import { useAccount } from '@/api/queries';

export interface PublishSource {
  /** uuid_short */
  server: string;
  serverName: string;
  /** instance slug, or null for the server itself */
  instance: string | null;
  software?: string | null;
  version?: string | null;
}

type Step = 1 | 2 | 3 | 4;

export function PublishWizard({
  source,
  open,
  onClose,
  onPublished,
}: {
  source: PublishSource | null;
  open: boolean;
  onClose: () => void;
  /** After it's saved (admin preset maker: approves it and marks it Official); may return the status it ends in. */
  onPublished?: (p: { id: string; slug: string; status?: string }) => Promise<string | undefined>;
}) {
  const me = useAccount().data;
  const [step, setStep] = useState<Step>(1);
  const slide = useStepSlide(step, open);
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'unlisted'>('public');
  const [version, setVersion] = useState('1.0.0');
  const [props, setProps] = useState(true);
  const [cap, setCap] = useState<Capture | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ status?: string; slug: string } | null>(null);

  const close = () => {
    setStep(1);
    setCap(null);
    setErr(null);
    setDone(null);
    onClose();
  };
  const okDetails =
    name.trim().length >= 3 &&
    name.trim().length <= 48 &&
    summary.trim().length <= 120 &&
    /^\d+\.\d+\.\d+$/.test(version.trim());
  const capture = async (withProps = props) => {
    if (!source) return;
    setBusy(true);
    setErr(null);
    try {
      setCap(
        await capturePreset(source.server, {
          target: source.instance,
          name: name.trim(),
          include_files: [],
          include_properties: withProps,
        }),
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const next = async () => {
    setErr(null);
    if (step === 1) {
      setStep(2);
      await capture();
    } else if (step === 2) setStep(3);
    else if (step === 3 && cap) {
      setBusy(true);
      try {
        const p = await publishPreset({
          name: name.trim(),
          summary: summary.trim(),
          body: '',
          tags: [],
          kind: 'preset',
          visibility,
          version: version.trim(),
          changelog: 'First version',
          manifest: cap.manifest,
        });
        const status = (await onPublished?.(p)) ?? p.status;
        setDone({ status, slug: p.slug });
        setStep(4);
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setBusy(false);
      }
    }
  };

  const comps = cap?.manifest.components ?? [];
  const soft = [source?.software, source?.version].filter(Boolean).join(' ');
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="xl"
      icon="upload"
      iconTone="acc"
      title="Publish preset"
      description={
        source
          ? `From ${source.instance ? `the instance “${source.instance}” on ` : ''}${source.serverName}.`
          : 'Pick a server to publish from.'
      }
      meta={
        source ? (
          <>
            {source.instance ? (
              <span>
                <Icon name="layers" size={13} />
                {source.instance}
              </span>
            ) : null}
            {soft ? <span>{soft}</span> : null}
            <span>{source.serverName}</span>
          </>
        ) : undefined
      }
      bodyClass="split h0-pubw"
      footerStart={step < 4 ? <span className="hint">Step {step} of 3</span> : undefined}
      footer={
        step === 4 ? (
          <Button variant="primary" size="lg" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            {step > 1 ? (
              <Button variant="outline" size="lg" onClick={() => setStep((s) => (s - 1) as Step)}>
                Back
              </Button>
            ) : (
              <Button variant="outline" size="lg" onClick={close}>
                Cancel
              </Button>
            )}
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!source || (step === 1 && !okDetails) || (step >= 2 && !cap)}
              onClick={() => void next()}
            >
              {step === 3 ? (visibility === 'public' ? 'Submit for review' : 'Publish') : 'Continue'}
            </Button>
          </>
        )
      }
    >
      <div className="lp">
        <span className="hint">Preview</span>
        <div className="card mk2">
          <div className="sh2">
            <span
              className="tile"
              style={{ background: 'linear-gradient(135deg,var(--hero-a),var(--hero-b))' }}
            >
              <Icon name="layers" size={18} />
            </span>
            <div className="grow">
              <b>{name.trim() || 'Your preset'}</b>
              <small>by {me?.username ?? 'you'} · Preset</small>
            </div>
          </div>
          <p>{summary.trim() || 'A one-line summary shows here.'}</p>
          <div className="mft">
            <span className="meta">
              <span>
                <Icon name="plug" size={12} />
                {cap ? comps.length : '—'}
              </span>
              <span>
                <Icon name="star" size={12} />
                New
              </span>
            </span>
            <span className="grow" />
            <button type="button" className="pbtn btn-sm" disabled>
              Install
            </button>
          </div>
        </div>
        <span className="hint">How it will look in the marketplace.</span>
      </div>
      <div className="rp">
        {step < 4 ? (
          <div className="steps">
            {(['Details', 'Contents', 'Review'] as const).map((l, i) => (
              <div
                key={l}
                className={i + 1 < step ? 'stp done' : i + 1 === step ? 'stp on' : 'stp'}
                aria-current={i + 1 === step ? 'step' : undefined}
              >
                <b>{i + 1 < step ? <Icon name="check" size={12} /> : i + 1}</b>
                {l}
              </div>
            ))}
          </div>
        ) : null}
        <div key={step} className={cn('h0-step', slide)}>
          {step === 1 ? (
            <div className="h0-stack">
              <Field label="Name" hint="3–48 characters">
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    maxLength={48}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                )}
              </Field>
              <Field label="One-line summary" hint={`${summary.length} / 120`}>
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    maxLength={120}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Who can find it">
                {() => (
                  <Segmented
                    label="Visibility"
                    value={visibility}
                    onChange={(v) => setVisibility(v as 'public' | 'unlisted')}
                    options={[
                      { value: 'public', label: 'Public' },
                      { value: 'unlisted', label: 'Unlisted (link only)' },
                    ]}
                  />
                )}
              </Field>
              <Field label="Version" hint="Like 1.0.0">
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    className="mono"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                  />
                )}
              </Field>
            </div>
          ) : step === 2 ? (
            <div className="h0-stack">
              <div className="fl" style={{ gap: 2 }}>
                <span style={{ color: 'var(--text)', fontWeight: 600 }}>What goes into the preset</span>
                <span className="hint">Secrets are always removed.</span>
              </div>
              {busy && !cap ? <p className="mute">Reading the server…</p> : null}
              {err ? (
                <Alert tone="error" title="Couldn’t read the server">
                  {err}
                </Alert>
              ) : null}
              {cap ? (
                <div className="lst">
                  <div className="lr">
                    <span className="tile" style={{ background: 'hsl(210 50% 50%/.22)' }}>
                      <Icon name="plug" size={16} />
                    </span>
                    <div className="grow">
                      <b>Plugins and mods</b>
                      <small>
                        {comps.length
                          ? `${comps.length} · ${comps
                              .slice(0, 3)
                              .map((c) => c.title || c.id)
                              .join(', ')}${comps.length > 3 ? '…' : ''}`
                          : 'None found from the marketplace'}
                      </small>
                    </div>
                    <span className="chip">Required</span>
                  </div>
                  <div className="lr">
                    <span className="tile" style={{ background: 'hsl(40 50% 50%/.22)' }}>
                      <Icon name="file" size={16} />
                    </span>
                    <div className="grow">
                      <b>Game settings</b>
                      <small>server.properties (difficulty, view distance…)</small>
                    </div>
                    <span className="chip">Optional</span>
                    <Switch
                      label="Include game settings"
                      checked={props}
                      onChange={(v) => {
                        setProps(v);
                        void capture(v);
                      }}
                    />
                  </div>
                  {cap.unmatched.length ? (
                    <div className="lr">
                      <span className="tile" style={{ background: 'hsl(330 50% 50%/.22)' }}>
                        <Icon name="help" size={16} />
                      </span>
                      <div className="grow">
                        <b>Left out: {cap.unmatched.length} uploaded files</b>
                        <small>
                          {cap.unmatched
                            .slice(0, 3)
                            .map((u) => u.path.split('/').pop())
                            .join(', ')}{' '}
                          aren’t from the marketplace, so others couldn’t download them.
                        </small>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              {cap?.secrets.length ? (
                <div className="alert noic">
                  <div>
                    <b>Removed for safety</b>
                    <div className="hint">{[...new Set(cap.secrets.map((x) => x.path))].join(', ')}</div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : step === 3 ? (
            <div className="h0-stack">
              <dl className="sum">
                <dt>Name</dt>
                <dd>{name.trim()}</dd>
                <dt>Summary</dt>
                <dd>{summary.trim() || '—'}</dd>
                <dt>Who can find it</dt>
                <dd>{visibility === 'public' ? 'Everyone' : 'People with the link'}</dd>
                <dt>Version</dt>
                <dd className="mono">{version.trim()}</dd>
                <dt>Contents</dt>
                <dd>
                  {comps.length} add-ons{props ? ', game settings' : ''}
                </dd>
                <dt>Software</dt>
                <dd>{soft || '—'}</dd>
              </dl>
              {visibility === 'public' ? (
                <Alert tone="warn" title="Public presets are reviewed first">
                  An admin checks it before it appears in the marketplace. Pick Unlisted to share it by link
                  only.
                </Alert>
              ) : null}
              {err ? (
                <Alert tone="error" title="Couldn’t publish">
                  {err}
                </Alert>
              ) : null}
            </div>
          ) : (
            <div className="h0-stack">
              <Chip tone={done?.status === 'published' ? 'running' : 'starting'}>
                {done?.status === 'published'
                  ? 'Published'
                  : visibility === 'public'
                    ? 'Pending review'
                    : 'Ready'}
              </Chip>
              <p>
                {visibility === 'public'
                  ? 'Thanks! It shows in the marketplace once an admin approves it. My library › My presets has its status.'
                  : 'It’s ready. Anyone with its link can open it; it doesn’t show in search.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </RichDialog>
  );
}

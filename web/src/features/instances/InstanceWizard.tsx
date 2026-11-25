// New instance (design system InstanceWizard): 1 Software → 2 Name and folder → 3 Review. The software step is the
// shared one (SoftwareStep.tsx, also used by New server and the admin's Create server). Software, versions and builds
// come from MCJars; creating installs the chosen build straight into `instances/<slug>/` with core file routes (no
// reinstall, so nothing can wipe the others, rule 7). Import uploads a zip of a server folder into the new folder
// first, then downloads the chosen software's jar over it. A marketplace modpack (`modpack`, from the item page's Set
// up) picks the software and version from the pack, then the engine installs the pack into the new folder (modpack.ts).

import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { freeSlug, type Instance, ROOT, validateNew } from '@h0/core/instances';
import { can as can_ } from '@h0/core/permissions';
import { Button, CheckField, cn, Icon, RichDialog, toast, useStepSlide } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useAccount } from '@/api/queries';
import { fileListQuery } from '@/features/files/queries';
import { applyPreset, copyInto, importZip, installFromMcjars } from './api';
import { installModpack, useModpack } from './modpack';
import {
  PickColumn,
  type SftpInfo,
  SoftwareMain,
  SoftwareRail,
  useSoftwareChoice,
  WizardSteps,
} from './SoftwareStep';

const makeActiveMsg = (on: boolean) =>
  on ? 'It’s the server’s instance now.' : 'Switch to it any time from Instances.';
const LISTS = ['whitelist.json', 'ops.json', 'banned-players.json', 'banned-ips.json'];

export function InstanceWizard({
  s,
  open,
  preset: presetSlug,
  modpack: modpackRef,
  onClose,
  items,
  active,
  running,
  onDone,
}: {
  s: ApiServer;
  open: boolean;
  /** open on this marketplace preset (`?preset=` from the marketplace) */
  preset?: string;
  /** open on this marketplace modpack (`?modpack=<provider>/<project>` from the item page's Set up) */
  modpack?: string;
  onClose: () => void;
  items: Instance[];
  active: Instance | null;
  running: boolean;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const [step, setStep] = useState(1);
  const slide = useStepSlide(step, open);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [copy, setCopy] = useState({ worlds: false, plugins: true, lists: true, props: false });
  const [switchTo, setSwitchTo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const pack = useModpack(open, modpackRef);
  const m = pack.data ?? null;
  const named = useRef('');
  if (open && m && named.current !== m.project_id) {
    named.current = m.project_id;
    setName((n) => n || m.title.slice(0, 64));
  }
  const c = useSoftwareChoice(open, {
    presetSlug,
    pack: m ? { software: m.software, version: m.version } : null,
    onPreset: (p) => setName((n) => n || p.name.slice(0, 64)),
  });
  const { kind, mc, mcType, verObj, buildObj, fromPreset, preset, sw, ver, pickLine, buildLine } = c;
  const ready1 = c.ready;
  const taken = items.map((i) => i.slug);
  const slugV = slug ?? freeSlug(name, taken);
  const first = items.length === 0;

  const srcRoot = active ? `${ROOT}/${active.slug}` : null;
  const src = useQuery({ ...fileListQuery(id, srcRoot ?? '/'), enabled: open && !!srcRoot });
  const entries = src.data?.entries ?? [];
  const worldDirs = entries
    .filter((e) => !e.file && (/^world/.test(e.name) || /_(nether|the_end)$/.test(e.name)))
    .map((e) => e.name);
  const activeKind = mc.data?.find((t) => t.slug === active?.meta?.software)?.kind;
  const sameKind = !!activeKind && activeKind === kind;
  const addonDir = kind === 'modded' ? 'mods' : 'plugins';
  const hasAddons = entries.some((e) => !e.file && e.name === addonDir) && sameKind;
  const lists = LISTS.filter((l) => entries.some((e) => e.file && e.name === l));
  const hasProps = entries.some((e) => e.file && e.name === 'server.properties');
  // an import brings its own worlds and lists: nothing is copied from the active instance
  const copyList = c.importing
    ? []
    : [
        ...(copy.worlds ? worldDirs : []),
        ...(copy.plugins && hasAddons ? [addonDir] : []),
        ...(copy.lists ? lists : []),
        ...(copy.props && hasProps ? ['server.properties'] : []),
      ];
  const account = useAccount();
  const sftpImport = c.importVia === 'sftp';
  const sftp: SftpInfo | null =
    s.sftp_host && account.data?.username && can_(s, 'files.sftp')
      ? { host: s.sftp_host, port: s.sftp_port, username: `${account.data.username}.${s.uuid_short}` }
      : null;
  const err = validateNew({ name: name || 'x', slug: slugV, software: sw, version: ver }, taken);
  const err2 = validateNew({ name, slug: slugV, software: sw, version: ver }, taken);

  const reset = () => {
    named.current = '';
    setStep(1);
    setName('');
    setSlug(null);
    setSwitchTo(false);
    setSent(null);
    c.reset();
  };
  const close = () => {
    reset();
    onClose();
  };
  const next = () => {
    if (step === 1 && ready1) {
      // Vanilla snapshot: "Start with a copy of the active world" ticks the worlds on the next step
      if (c.snapCopy && worldDirs.length) setCopy((x) => ({ ...x, worlds: true }));
      setStep(2);
    } else if (step === 2 && !err2) setStep(3);
    else if (step === 3) void create();
  };
  const create = async () => {
    setBusy(true);
    try {
      // over SFTP the folder is filled after Create, so the new instance isn't started or switched to yet
      const makeActive = sftpImport ? first : first || switchTo;
      if (!mcType || !verObj || !buildObj) throw new Error('Pick software and a version first.');
      await installFromMcjars(id, {
        slug: slugV,
        meta: {
          name: name.trim(),
          created: new Date().toISOString(),
          origin: c.zip
            ? `imported from ${c.zip.name}`
            : sftpImport
              ? 'imported over SFTP'
              : copyList.length && active
                ? `copied from ${active.meta?.name || active.slug}`
                : undefined,
        },
        type: mcType.id,
        software: mcType.slug,
        version: verObj.id,
        build: buildObj.id,
        java: verObj.java,
        active: false,
        makeActive,
        // copying worlds from the running instance: stop it so the copy is consistent
        stop: running && copyList.length > 0 && copy.worlds && worldDirs.length > 0,
        currentImage: s.image,
        images: Object.values(s.egg?.docker_images ?? {}),
        canImage: can_(s, 'startup.docker-image'),
        start: sftpImport ? running && !first : running || makeActive,
        onStep: (t) => toast({ title: t, tone: 'working' }),
        prepare: c.zip
          ? () =>
              importZip(
                id,
                slugV,
                c.zip as File,
                (t) => toast({ title: t, tone: 'working' }),
                (n, total) => setSent(Math.round((n / total) * 100)),
              )
          : srcRoot && copyList.length
            ? () => copyInto(id, srcRoot, slugV, copyList)
            : undefined,
      });
      if (m && !fromPreset)
        await installModpack(id, slugV, m, (t: string) => toast({ title: t, tone: 'working' }));
      if (fromPreset && preset)
        await applyPreset(id, preset.slug, slugV, name.trim(), (t: string) =>
          toast({ title: t, tone: 'working' }),
        );
      toast(
        sftpImport
          ? {
              title: `Now upload your folder to ${ROOT}/${slugV}/`,
              description: `Connect to ${sftp?.host}:${sftp?.port} as ${sftp?.username}, then switch to it from Instances.`,
              tone: 'ok',
            }
          : {
              title: `${name.trim()} is ready`,
              description: makeActiveMsg(first || switchTo),
              tone: 'ok',
            },
      );
      close();
      void onDone();
    } catch (e) {
      toast({ title: 'Couldn’t create the instance', description: (e as Error)?.message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const activeName = active?.meta?.name || active?.slug || '';
  const sub =
    step === 1
      ? modpackRef
        ? pack.isError
          ? `${(pack.error as Error).message} Pick the software yourself, or go back to the marketplace.`
          : m
            ? `Setting up ${m.title} ${m.version_number}: it runs on the software picked here.`
            : 'Loading the modpack…'
        : 'Pick what this instance runs. You name it on the next step.'
      : step === 2
        ? 'Name it, and choose what to bring along.'
        : `Check it, then create.${active && !switchTo ? ` ${activeName} restarts after the install.` : ''}`;

  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title="New instance"
      description={sub}
      icon="layers"
      iconTone="acc"
      size="xl"
      meta={
        <>
          <span>
            <Icon name="box" size={12} />
            {s.name}
          </span>
          <span>
            {items.length} {items.length === 1 ? 'instance' : 'instances'}
          </span>
        </>
      }
      bodyClass="nw h0-p0"
      footerStart={
        <>
          <span className="hint">
            {busy && sent != null && sent < 100 ? `Uploading ${sent} %` : `Step ${step} of 3`}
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
          <Button variant="primary" busy={busy} disabled={step === 1 ? !ready1 : !!err2} onClick={next}>
            {step === 3 ? 'Create instance' : 'Continue'}
          </Button>
        </>
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Enter continues, as the footer hint says */}
      <div
        className="iw"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            next();
          }
        }}
      >
        {step === 1 ? <SoftwareRail c={c} allowImport /> : <PickColumn c={c} onChange={() => setStep(1)} />}
        <div className="iw-main">
          <WizardSteps labels={['Software', 'Name and folder', 'Review']} step={step} />
          <div key={step} className={cn('h0-step', slide)}>
            {step === 1 ? (
              <SoftwareMain
                c={c}
                sftp={sftp}
                planMiB={s.limits.memory}
                extras={{ activeWorld: worldDirs.length > 0 }}
                like={
                  active?.meta?.version && sameKind
                    ? { version: active.meta.version, name: activeName }
                    : null
                }
              />
            ) : step === 2 ? (
              <>
                <div className="iw-row">
                  <div className="fl">
                    <label htmlFor="iwn">Instance name</label>
                    <input
                      id="iwn"
                      className="inp"
                      value={name}
                      maxLength={64}
                      autoFocus
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Skyblock 1.21"
                    />
                    <span className="hint">Shown in the switcher and on the Instances page.</span>
                  </div>
                  <div className="fl">
                    <label htmlFor="iwf">Folder</label>
                    <div className="ig">
                      <code>/instances/</code>
                      <input
                        id="iwf"
                        className="mono"
                        value={slugV}
                        onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                      />
                    </div>
                    <span className="hint" role={name && err ? 'alert' : undefined}>
                      {name && err && (err.includes('folder') || err.includes('exists'))
                        ? err
                        : 'Letters, numbers and dashes. Can’t change later.'}
                    </span>
                  </div>
                </div>
                {active && entries.length && !c.importing ? (
                  <div className="fl" style={{ gap: 8 }}>
                    <span className="h0-lbl">Copy from {activeName}</span>
                    <div className="nw-cp">
                      {worldDirs.length ? (
                        <CheckField
                          title="Worlds"
                          description={`${worldDirs.length} ${worldDirs.length === 1 ? 'world' : 'worlds'}`}
                          checked={copy.worlds}
                          onChange={(v) => setCopy({ ...copy, worlds: v })}
                        />
                      ) : null}
                      {hasAddons ? (
                        <CheckField
                          title={kind === 'modded' ? 'Mods and their configs' : 'Plugins and their configs'}
                          description="Same kind of software, so they fit"
                          checked={copy.plugins}
                          onChange={(v) => setCopy({ ...copy, plugins: v })}
                        />
                      ) : null}
                      {lists.length ? (
                        <CheckField
                          title="Whitelist, ops and bans"
                          description={lists.join(', ')}
                          checked={copy.lists}
                          onChange={(v) => setCopy({ ...copy, lists: v })}
                        />
                      ) : null}
                      {hasProps ? (
                        <CheckField
                          title="server.properties"
                          description="Same port, MOTD and game settings"
                          checked={copy.props}
                          onChange={(v) => setCopy({ ...copy, props: v })}
                        />
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {!first ? (
                  <div className="fl">
                    <span className="h0-lbl" id="iw-ready">
                      When it’s ready
                    </span>
                    <div className="seg" role="radiogroup" aria-labelledby="iw-ready">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!switchTo}
                        className={!switchTo ? 'on' : ''}
                        onClick={() => setSwitchTo(false)}
                      >
                        Keep {activeName || 'the current one'}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={switchTo}
                        className={switchTo ? 'on' : ''}
                        onClick={() => setSwitchTo(true)}
                      >
                        Switch to it
                      </button>
                    </div>
                    <span className="hint">
                      One instance runs at a time. The install stops the server for a minute or two.
                    </span>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <dl className="nw-rv">
                  <div>
                    <dt>Software</dt>
                    <dd>
                      {pickLine} · {buildLine}
                    </dd>
                    <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                      Edit
                    </Button>
                  </div>
                  {fromPreset && preset ? (
                    <div>
                      <dt>Preset</dt>
                      <dd>
                        {preset.name} · by {preset.publisher.name}
                      </dd>
                      <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                        Edit
                      </Button>
                    </div>
                  ) : null}
                  <div>
                    <dt>Name</dt>
                    <dd>{name}</dd>
                    <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                      Edit
                    </Button>
                  </div>
                  <div>
                    <dt>Folder</dt>
                    <dd className="mono">{`${ROOT}/${slugV}`}</dd>
                    <span />
                  </div>
                  {c.zip ? (
                    <div>
                      <dt>Import</dt>
                      <dd>
                        {c.zip.name} · {bytes(c.zip.size)}
                      </dd>
                      <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                        Edit
                      </Button>
                    </div>
                  ) : null}
                  <div>
                    <dt>Copies</dt>
                    <dd>
                      {copyList.length
                        ? copyList.join(', ')
                        : c.zip
                          ? 'Nothing, the zip brings its own'
                          : 'Nothing, a fresh start'}
                    </dd>
                    {active ? (
                      <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                        Edit
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                  <div>
                    <dt>Disk</dt>
                    <dd>
                      {s.limits.disk
                        ? `Shares the server’s ${bytes(s.limits.disk * 1024 * 1024)}`
                        : 'No disk limit'}
                    </dd>
                    <span />
                  </div>
                </dl>
                <div className="fl" style={{ gap: 6 }}>
                  <span className="h0-lbl">What happens next</span>
                  <div className="nw-q">
                    {[
                      running && (first || switchTo || (copy.worlds && worldDirs.length))
                        ? 'Stop the server and save the worlds'
                        : null,
                      copyList.length
                        ? `Copy ${copyList.length} ${copyList.length === 1 ? 'item' : 'items'} from ${activeName}`
                        : null,
                      c.zip ? `Upload ${c.zip.name} and unpack it into the folder` : null,
                      c.zip
                        ? `Download ${pickLine} over its jar`
                        : `Make the folder and download ${pickLine}`,
                      sftpImport
                        ? `Then you upload your server folder into ${ROOT}/${slugV}/ over SFTP`
                        : null,
                      fromPreset && preset ? `Add ${preset.name}’s add-ons, settings and world` : null,
                      'Accept the EULA on the first start and make the configs',
                      first || switchTo
                        ? `Start ${name || 'it'} as the server’s instance`
                        : `Start ${activeName} again; ${name || 'it'} shows in Instances as Ready`,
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
              </>
            )}
          </div>
        </div>
      </div>
    </RichDialog>
  );
}

// New instance (design system InstanceWizard): 1 Software → 2 Name and folder → 3 Review. Software, versions
// (releases and snapshots, with dates) and builds come from MCJars (owner, 2026-11-17); creating installs the chosen
// build straight into `instances/<slug>/` with core file routes (no reinstall, so nothing can wipe the others, rule
// 7). The tiles stay a short curated list per type so the step isn't overwhelming.

import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { freeSlug, type Instance, javaFor, ROOT, type SoftwareKind, validateNew } from '@h0/core/instances';
import { softwareLogo } from '@h0/core/logos';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { can as can_ } from '@h0/core/permissions';
import { Button, CheckField, Icon, type IconName, RichDialog, Select, toast } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fileListQuery } from '@/features/files/queries';
import { applyPreset, copyInto, installFromMcjars } from './api';
import { shortDate, swName, useMcBuilds, useMcTypes, useMcVersions } from './mcjarsQueries';

type Tile = { id: string; label: string; hint: string; takes: string; ok: boolean };
const TYPES: {
  id: SoftwareKind;
  label: string;
  small: string;
  icon: IconName;
  hue: number;
  tiles: Tile[];
}[] = [
  {
    id: 'plugins',
    label: 'Plugins',
    small: 'Paper, Purpur, Folia, Spigot',
    icon: 'plug',
    hue: 210,
    tiles: [
      {
        id: 'paper',
        label: 'Paper',
        hint: 'Fast, runs Bukkit and Spigot plugins',
        takes: 'Most plugins',
        ok: true,
      },
      {
        id: 'purpur',
        label: 'Purpur',
        hint: 'Paper plus extra gameplay settings',
        takes: 'Paper plugins',
        ok: true,
      },
      {
        id: 'folia',
        label: 'Folia',
        hint: 'Splits the world across CPU cores',
        takes: 'Few plugins',
        ok: false,
      },
      {
        id: 'spigot',
        label: 'Spigot',
        hint: 'The original, slower than Paper',
        takes: 'Bukkit plugins',
        ok: false,
      },
    ],
  },
  {
    id: 'modded',
    label: 'Modded',
    small: 'Fabric, NeoForge, Forge, Quilt',
    icon: 'box',
    hue: 30,
    tiles: [
      {
        id: 'fabric',
        label: 'Fabric',
        hint: 'Light loader, quick to update',
        takes: 'Fabric mods',
        ok: true,
      },
      { id: 'neoforge', label: 'NeoForge', hint: 'The modern Forge', takes: 'NeoForge mods', ok: false },
      {
        id: 'forge',
        label: 'Forge',
        hint: 'The classic loader, big modpacks',
        takes: 'Forge mods',
        ok: false,
      },
      { id: 'quilt', label: 'Quilt', hint: 'Fabric-compatible fork', takes: 'Most Fabric mods', ok: false },
    ],
  },
  {
    id: 'vanilla',
    label: 'Vanilla',
    small: 'Mojang’s own server',
    icon: 'globe',
    hue: 126,
    tiles: [
      {
        id: 'vanilla',
        label: 'Vanilla',
        hint: 'Mojang’s own server, no plugins or mods',
        takes: 'Datapacks',
        ok: true,
      },
    ],
  },
  {
    id: 'proxy',
    label: 'Proxy',
    small: 'Velocity, BungeeCord',
    icon: 'plug',
    hue: 271,
    tiles: [
      {
        id: 'velocity',
        label: 'Velocity',
        hint: 'Modern proxy, secure forwarding',
        takes: 'Velocity plugins',
        ok: false,
      },
      {
        id: 'bungeecord',
        label: 'BungeeCord',
        hint: 'The classic proxy',
        takes: 'Bungee plugins',
        ok: false,
      },
      { id: 'waterfall', label: 'Waterfall', hint: 'End of life', takes: 'Bungee plugins', ok: false },
    ],
  },
];
const CAPS: Record<SoftwareKind, { t: string; s: 'ok' | 'no' | 'wn' }[]> = {
  plugins: [
    { t: 'Plugins', s: 'ok' },
    { t: 'Datapacks', s: 'ok' },
    { t: 'Resource packs', s: 'ok' },
    { t: 'Bedrock players, with Geyser', s: 'wn' },
    { t: 'Mods', s: 'no' },
  ],
  modded: [
    { t: 'Plugins', s: 'no' },
    { t: 'Datapacks', s: 'ok' },
    { t: 'Resource packs', s: 'ok' },
    { t: 'Bedrock players, with Geyser', s: 'wn' },
    { t: 'Mods', s: 'ok' },
  ],
  vanilla: [
    { t: 'Plugins', s: 'no' },
    { t: 'Datapacks', s: 'ok' },
    { t: 'Resource packs', s: 'ok' },
    { t: 'Bedrock players, with Geyser', s: 'no' },
    { t: 'Mods', s: 'no' },
  ],
  proxy: [
    { t: 'Plugins', s: 'ok' },
    { t: 'Datapacks', s: 'no' },
    { t: 'Resource packs', s: 'no' },
    { t: 'Bedrock players, with Geyser', s: 'wn' },
    { t: 'Mods', s: 'no' },
  ],
};
const makeActiveMsg = (on: boolean) =>
  on ? 'It’s the server’s instance now.' : 'Switch to it any time from Instances.';
const CAP_ICON = { ok: 'check', no: 'x', wn: 'help' } as const;
const LISTS = ['whitelist.json', 'ops.json', 'banned-players.json', 'banned-ips.json'];

export function InstanceWizard({
  s,
  open,
  preset: presetSlug,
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
  onClose: () => void;
  items: Instance[];
  active: Instance | null;
  running: boolean;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<SoftwareKind>('plugins');
  // start from a marketplace preset: its software and version come from MCJars, then the extension adds the rest
  const [preset, setPreset] = useState<PresetCard | null>(null);
  const [fromPreset, setFromPreset] = useState(!!presetSlug);
  const [sw, setSw] = useState('paper');
  const [ver, setVer] = useState('');
  const [buildId, setBuildId] = useState<number | null>(null);
  const [find, setFind] = useState('');
  const [chan, setChan] = useState<'rel' | 'snap'>('rel');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [copy, setCopy] = useState({ worlds: false, plugins: true, lists: true, props: false });
  const [switchTo, setSwitchTo] = useState(false);
  const [busy, setBusy] = useState(false);
  const taken = items.map((i) => i.slug);
  const slugV = slug ?? freeSlug(name, taken);
  const type = TYPES.find((t) => t.id === kind) ?? TYPES[0];
  const mc = useMcTypes(open);
  const mcType = mc.data?.find((t) => t.slug === sw) ?? null;
  // a tile is offered when MCJars has it (Waterfall is end of life and stays greyed)
  const can = (id: string) => !!mc.data?.some((t) => t.slug === id && !t.deprecated);
  const tile = type?.tiles.find((t) => t.id === sw);
  const vq = useMcVersions(open ? (mcType?.id ?? null) : null);
  const allVers = vq.data ?? [];
  const verObj = allVers.find((v) => v.id === ver) ?? null;
  const bq = useMcBuilds(open ? (mcType?.id ?? null) : null, verObj?.id ?? null);
  const buildObj = bq.data?.find((b) => b.id === buildId) ?? bq.data?.[0] ?? null;
  const java = verObj?.java ?? javaFor(ver);
  // the newest release once the list loads (and after switching software)
  if (open && allVers.length && !verObj && !(fromPreset && preset)) {
    const latest = allVers.find((v) => !v.snapshot) ?? allVers[0];
    if (latest && latest.id !== ver) setVer(latest.id);
  }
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
  const copyList = [
    ...(copy.worlds ? worldDirs : []),
    ...(copy.plugins && hasAddons ? [addonDir] : []),
    ...(copy.lists ? lists : []),
    ...(copy.props && hasProps ? ['server.properties'] : []),
  ];

  const versions = allVers.filter(
    (v) => (chan === 'snap' ? v.snapshot : !v.snapshot) && v.id.includes(find.trim()),
  );
  const newestRel = allVers.find((v) => !v.snapshot)?.id;
  const presets = useQuery({
    queryKey: ['market', 'presets', 'wizard'],
    queryFn: () => listPresets({ sort: 'popular' }),
    enabled: open && fromPreset,
    staleTime: 60_000,
    retry: false,
  });
  const presetList = (presets.data?.presets ?? []).filter((p) => p.kind === 'preset');
  const pickPreset = (p: PresetCard) => {
    setPreset(p);
    const t = mc.data?.find((x) => x.slug === p.software);
    if (t) setKind(t.kind);
    setSw(p.software);
    setVer(p.version);
    setBuildId(null);
    if (!name) setName(p.name.slice(0, 64));
  };
  // arriving from the marketplace: choose that preset once the lists load
  const wanted = presetSlug && !preset ? presetList.find((p) => p.slug === presetSlug) : undefined;
  if (open && fromPreset && wanted && mc.data) pickPreset(wanted);
  const presetReady = !!preset && !!mc.data?.some((t) => t.slug === preset.software);
  const ready1 = fromPreset
    ? presetReady && !!verObj && !!buildObj
    : !!tile && can(tile.id) && !!verObj && !!buildObj;
  const err = validateNew({ name: name || 'x', slug: slugV, software: sw, version: ver }, taken);
  const err2 = validateNew({ name, slug: slugV, software: sw, version: ver }, taken);

  const reset = () => {
    setStep(1);
    setName('');
    setSlug(null);
    setFind('');
    setSwitchTo(false);
    setFromPreset(false);
    setPreset(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  const next = () => {
    if (step === 1 && ready1) setStep(2);
    else if (step === 2 && !err2) setStep(3);
    else if (step === 3) void create();
  };
  const create = async () => {
    setBusy(true);
    try {
      const makeActive = first || switchTo;
      if (!mcType || !verObj || !buildObj) throw new Error('Pick software and a version first.');
      await installFromMcjars(id, {
        slug: slugV,
        meta: {
          name: name.trim(),
          created: new Date().toISOString(),
          origin: copyList.length && active ? `copied from ${active.meta?.name || active.slug}` : undefined,
        },
        type: mcType.id,
        software: mcType.slug,
        version: verObj.id,
        build: buildObj.id,
        java: verObj.java,
        active: false,
        makeActive,
        // copying worlds from the running instance: stop it so the copy is consistent
        stop: running && copy.worlds && worldDirs.length > 0,
        currentImage: s.image,
        images: Object.values(s.egg?.docker_images ?? {}),
        canImage: can_(s, 'startup.docker-image'),
        start: running || makeActive,
        onStep: (t) => toast({ title: t, tone: 'working' }),
        prepare: srcRoot && copyList.length ? () => copyInto(id, srcRoot, slugV, copyList) : undefined,
      });
      if (fromPreset && preset)
        await applyPreset(id, preset.slug, slugV, name.trim(), (t: string) =>
          toast({ title: t, tone: 'working' }),
        );
      toast({
        title: `${name.trim()} is ready`,
        description: makeActiveMsg(first || switchTo),
        tone: 'ok',
      });
      close();
      void onDone();
    } catch (e) {
      toast({ title: 'Couldn’t create the instance', description: (e as Error)?.message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const activeName = active?.meta?.name || active?.slug || '';
  const pickLine = `${swName(mc.data, sw)} ${ver}`;
  const buildLine = buildObj ? `build ${buildObj.name || buildObj.number}` : 'newest build';
  const sub =
    step === 1
      ? 'Pick what this instance runs. You name it on the next step.'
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
          <span className="hint">Step {step} of 3</span>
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
        {step === 1 ? (
          <div className="iw-types" role="radiogroup" aria-label="Server type">
            <span className="hint">Server type</span>
            {TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="iw-t"
                role="radio"
                aria-checked={!fromPreset && kind === t.id}
                onClick={() => {
                  setFromPreset(false);
                  setPreset(null);
                  setKind(t.id);
                  const firstOk = t.tiles.find((x) => can(x.id));
                  setSw(firstOk?.id ?? t.tiles[0]?.id ?? '');
                  setVer('');
                  setBuildId(null);
                }}
              >
                <span className="tile" style={{ background: `hsl(${t.hue} 50% 50%/.22)` }}>
                  <Icon name={t.icon} size={18} />
                </span>
                <span className="grow">
                  <b>{t.label}</b>
                  <small>{t.small}</small>
                </span>
              </button>
            ))}
            <div className="sep2" />
            <span className="hint">Or start from</span>
            <button
              type="button"
              className="iw-t"
              role="radio"
              aria-checked={fromPreset}
              onClick={() => {
                setFromPreset(true);
                setPreset(null);
                setVer('');
                setBuildId(null);
              }}
            >
              <span className="tile" style={{ background: 'hsl(330 50% 50%/.22)' }}>
                <Icon name="store" size={18} />
              </span>
              <span className="grow">
                <b>A preset</b>
                <small>Software, add-ons and settings in one go</small>
              </span>
            </button>
            <button
              type="button"
              className="iw-t"
              role="radio"
              aria-checked={false}
              disabled
              title="Upload a zip in Files, then duplicate it"
            >
              <span className="tile" style={{ background: 'hsl(190 50% 50%/.22)' }}>
                <Icon name="upload" size={18} />
              </span>
              <span className="grow">
                <b>Import</b>
                <small>Not yet: upload in Files</small>
              </span>
            </button>
          </div>
        ) : (
          <div className="nw-pick">
            <span className="hint">Your pick</span>
            <div className="nw-pc">
              <div className="h">
                <span className="tile">
                  <Icon name={type?.icon ?? 'box'} size={18} />
                </span>
                <span>
                  <b>{pickLine}</b>
                  <small>{buildLine}</small>
                </span>
              </div>
              <dl>
                <dt>Type</dt>
                <dd>{type?.label}</dd>
                <dt>Java</dt>
                <dd>{java}</dd>
              </dl>
              <Button variant="ghost" size="sm" icon="arrl" onClick={() => setStep(1)}>
                Change software
              </Button>
            </div>
            <div className="nw-pc">
              <small>Runs here</small>
              <span className="sws-note">
                <Icon name="check" size={12} />
                {CAPS[kind]
                  .filter((c) => c.s === 'ok')
                  .map((c) => c.t)
                  .join(' · ')}
              </span>
            </div>
          </div>
        )}
        <div className="iw-main">
          <div className="steps">
            {['Software', 'Name and folder', 'Review'].map((l, k) => (
              <div key={l} className={step === k + 1 ? 'stp on' : step > k + 1 ? 'stp done' : 'stp'}>
                <b>{step > k + 1 ? <Icon name="check" size={12} /> : k + 1}</b>
                {l}
              </div>
            ))}
          </div>
          {step === 1 && fromPreset ? (
            <>
              <div className="sws-sw n3" role="radiogroup" aria-label="Presets">
                {presetList.slice(0, 12).map((p) => {
                  const ok = !!mc.data?.some((t) => t.slug === p.software);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={preset?.id === p.id ? 'pk on' : 'pk'}
                      role="radio"
                      aria-checked={preset?.id === p.id}
                      disabled={!ok && !mc.isPending}
                      onClick={() => pickPreset(p)}
                    >
                      <span className={preset?.id === p.id ? 'rad on' : 'rad'} />
                      <b>{p.name}</b>
                      <small>{p.summary}</small>
                      <span className="tg2">
                        {swName(mc.data, p.software)} {p.version}
                        {p.publisher.verified ? ' · verified' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
              {presets.isPending ? (
                <span className="hint">Loading presets…</span>
              ) : presets.isError || presets.data === null ? (
                <span className="hint">
                  Presets need the marketplace on this panel. Pick a server type instead.
                </span>
              ) : !presetList.length ? (
                <span className="hint">
                  No presets yet. Publish one from a server you like, or pick a server type on the left.
                </span>
              ) : null}
              {preset ? (
                <div className="sws-vp">
                  <div className="hd2">
                    <b>
                      {swName(mc.data, preset.software)} {preset.version}
                    </b>
                  </div>
                  <div className="swp-b">
                    <span className="lb">Build</span>
                    <Select
                      label="Build"
                      value={buildObj ? String(buildObj.id) : ''}
                      onChange={(v) => setBuildId(Number(v))}
                      disabled={!bq.data?.length}
                      placeholder={bq.isFetching || vq.isFetching ? 'Loading…' : 'Not on MCJars'}
                      options={(bq.data ?? []).slice(0, 50).map((b, i) => ({
                        value: String(b.id),
                        label: `${b.name || `#${b.number}`}${i === 0 ? ' · newest' : ''}`,
                        aside: shortDate(b.created),
                      }))}
                    />
                    <span className="hint">
                      {vq.data && !verObj
                        ? `MCJars has no ${preset.version} for ${swName(mc.data, preset.software)}.`
                        : 'Then its add-ons, settings and world are added.'}
                    </span>
                  </div>
                </div>
              ) : null}
            </>
          ) : step === 1 ? (
            <>
              <div
                className={`sws-sw${type?.tiles.length === 3 ? ' n3' : type?.tiles.length === 1 ? ' n1' : ''}`}
                role="radiogroup"
                aria-label={`${type?.label} server software`}
              >
                {type?.tiles.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={sw === t.id ? 'pk on' : 'pk'}
                    role="radio"
                    aria-checked={sw === t.id}
                    disabled={!can(t.id)}
                    onClick={() => {
                      setSw(t.id);
                      setVer('');
                      setBuildId(null);
                    }}
                  >
                    <span className={sw === t.id ? 'rad on' : 'rad'} />
                    <b>
                      {softwareLogo(t.id) ? (
                        <img
                          className="h0-logo"
                          src={softwareLogo(t.id) ?? ''}
                          alt=""
                          width={16}
                          height={16}
                        />
                      ) : null}
                      {t.label}
                    </b>
                    <small>
                      {can(t.id) || mc.isPending
                        ? t.hint
                        : mc.isError
                          ? 'MCJars is unreachable'
                          : 'End of life'}
                    </small>
                    <span className="tg2">{t.takes}</span>
                  </button>
                ))}
              </div>
              <div className="sws-vp">
                <div className="hd2">
                  <b>{swName(mc.data, sw)} versions</b>
                  <div className="spill">
                    <Icon name="search" size={14} />
                    <input
                      placeholder="Find a version"
                      aria-label="Find a version"
                      value={find}
                      onChange={(e) => setFind(e.target.value)}
                    />
                  </div>
                  <div className="tl" role="tablist" aria-label="Channel">
                    <button
                      type="button"
                      className={chan === 'rel' ? 'on' : ''}
                      role="tab"
                      aria-selected={chan === 'rel'}
                      onClick={() => setChan('rel')}
                    >
                      Releases
                    </button>
                    <button
                      type="button"
                      className={chan === 'snap' ? 'on' : ''}
                      role="tab"
                      aria-selected={chan === 'snap'}
                      onClick={() => setChan('snap')}
                    >
                      Snapshots
                    </button>
                  </div>
                </div>
                <div
                  className="swp-v"
                  role="listbox"
                  aria-label={`${swName(mc.data, sw)} versions`}
                  aria-busy={vq.isFetching}
                >
                  {versions.slice(0, 200).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      role="option"
                      aria-selected={ver === v.id}
                      onClick={() => {
                        setVer(v.id);
                        setBuildId(null);
                      }}
                    >
                      <span>
                        {v.id}{' '}
                        <small>
                          {[shortDate(v.created), v.java ? `Java ${v.java}` : ''].filter(Boolean).join(' · ')}
                        </small>
                      </span>
                      {v.snapshot ? (
                        <span className="chip exp">
                          <span className="dot warn" />
                          Experimental
                        </span>
                      ) : v.id === newestRel && !find ? (
                        <span className="chip">Latest</span>
                      ) : active?.meta?.version === v.id && sameKind ? (
                        <span className="chip">Like {activeName}</span>
                      ) : (
                        <span />
                      )}
                      <span>{ver === v.id ? <Icon name="check" size={14} /> : null}</span>
                    </button>
                  ))}
                  {vq.isPending && mcType ? (
                    <div className="hint" style={{ padding: '8px 10px' }}>
                      Loading versions…
                    </div>
                  ) : vq.isError || mc.isError ? (
                    <div className="hint" style={{ padding: '8px 10px' }}>
                      Couldn’t reach MCJars for the version list.{' '}
                      <button
                        type="button"
                        className="lnk"
                        onClick={() => void (mc.isError ? mc.refetch() : vq.refetch())}
                      >
                        Try again
                      </button>
                    </div>
                  ) : !versions.length && mcType ? (
                    <div className="hint" style={{ padding: '8px 10px' }}>
                      {find
                        ? `No version matches “${find}”.`
                        : chan === 'snap'
                          ? 'No snapshots right now.'
                          : 'No versions.'}
                    </div>
                  ) : null}
                  {chan === 'snap' && versions.length ? (
                    <div className="hint" style={{ padding: '8px 10px' }}>
                      Snapshots are test versions and can break worlds: try them on a copy.
                    </div>
                  ) : null}
                </div>
                <div className="swp-b">
                  <span className="lb">Build</span>
                  <Select
                    label="Build"
                    value={buildObj ? String(buildObj.id) : ''}
                    onChange={(v) => setBuildId(Number(v))}
                    disabled={!bq.data?.length}
                    placeholder={bq.isFetching ? 'Loading…' : 'Pick a version'}
                    options={(bq.data ?? []).slice(0, 50).map((b, i) => ({
                      value: String(b.id),
                      label: `${b.name || `#${b.number}`}${i === 0 ? ' · newest' : ''}`,
                      aside: shortDate(b.created),
                    }))}
                  />
                  <span className="hint">From MCJars. Java {java}.</span>
                </div>
              </div>
              <div className="fl" style={{ gap: 6 }}>
                <span className="h0-lbl" id="iw-caps">
                  What runs here
                </span>
                <div className="iw-caps" role="group" aria-labelledby="iw-caps">
                  {CAPS[kind].map((c) => (
                    <span key={c.t} className={`cmp ${c.s}`}>
                      <Icon name={CAP_ICON[c.s]} size={13} />
                      {c.t}
                      <span className="sr-only">
                        {c.s === 'ok' ? ' (yes)' : c.s === 'no' ? ' (no)' : ' (with an add-on)'}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </>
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
              {active && entries.length ? (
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
                <div>
                  <dt>Copies</dt>
                  <dd>{copyList.length ? copyList.join(', ') : 'Nothing, a fresh start'}</dd>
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
                    `Make the folder and download ${pickLine}`,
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
    </RichDialog>
  );
}

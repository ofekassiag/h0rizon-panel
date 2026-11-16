// New instance (design system InstanceWizard): 1 Software → 2 Name and folder → 3 Review. Creating writes the
// instance description and queues a non-truncating reinstall (rule 7). Only software the egg's installer can set up
// is selectable; the others are shown greyed with the reason (docs/DESIGN_GAPS.md).
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import {
  freeSlug,
  type Instance,
  javaFor,
  ROOT,
  type SoftwareKind,
  SUGGESTED_VERSIONS,
  softwareLabel,
  VERSION_RE,
  validateNew,
} from '@h0/core/instances';
import { Button, CheckField, Icon, type IconName, RichDialog, toast } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fileListQuery } from '@/features/files/queries';
import { copyInto, installInstance } from './api';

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
const CAP_ICON = { ok: 'check', no: 'x', wn: 'help' } as const;
const LISTS = ['whitelist.json', 'ops.json', 'banned-players.json', 'banned-ips.json'];

export function InstanceWizard({
  s,
  open,
  onClose,
  items,
  active,
  running,
  onDone,
}: {
  s: ApiServer;
  open: boolean;
  onClose: () => void;
  items: Instance[];
  active: Instance | null;
  running: boolean;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<SoftwareKind>('plugins');
  const [sw, setSw] = useState('paper');
  const [ver, setVer] = useState(SUGGESTED_VERSIONS[2] as string);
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
  const tile = type?.tiles.find((t) => t.id === sw);
  const first = items.length === 0;

  const srcRoot = active ? `${ROOT}/${active.slug}` : null;
  const src = useQuery({ ...fileListQuery(id, srcRoot ?? '/'), enabled: open && !!srcRoot });
  const entries = src.data?.entries ?? [];
  const worldDirs = entries
    .filter((e) => !e.file && (/^world/.test(e.name) || /_(nether|the_end)$/.test(e.name)))
    .map((e) => e.name);
  const sameKind =
    active?.meta &&
    (['paper', 'purpur'].includes(active.meta.software)
      ? 'plugins'
      : active.meta.software === 'fabric'
        ? 'modded'
        : 'vanilla') === kind;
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

  const versions = (chan === 'rel' ? SUGGESTED_VERSIONS : []).filter((v) => v.includes(find.trim()));
  const typed = find.trim();
  const custom = typed && VERSION_RE.test(typed) && !SUGGESTED_VERSIONS.includes(typed) ? typed : null;
  const err = validateNew({ name: name || 'x', slug: slugV, software: sw, version: ver }, taken);
  const err2 = validateNew({ name, slug: slugV, software: sw, version: ver }, taken);

  const reset = () => {
    setStep(1);
    setName('');
    setSlug(null);
    setFind('');
    setSwitchTo(false);
  };
  const close = () => {
    reset();
    onClose();
  };
  const next = () => {
    if (step === 1 && tile?.ok && VERSION_RE.test(ver)) setStep(2);
    else if (step === 2 && !err2) setStep(3);
    else if (step === 3) void create();
  };
  const create = async () => {
    setBusy(true);
    try {
      const makeActive = first || switchTo;
      await installInstance(
        id,
        slugV,
        {
          name: name.trim(),
          software: sw,
          version: ver.trim(),
          created: new Date().toISOString(),
          origin: copyList.length && active ? `copied from ${active.meta?.name || active.slug}` : undefined,
        },
        {
          makeActive,
          start: running || makeActive,
          onStep: (t) => toast({ title: t, tone: 'working' }),
          prepare: srcRoot && copyList.length ? () => copyInto(id, srcRoot, slugV, copyList) : undefined,
        },
      );
      toast({
        title: `Installing ${name.trim()}`,
        description: 'Follow it in the console. It shows as Ready when done.',
        tone: 'working',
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
  const pickLine = `${softwareLabel(sw)} ${ver}`;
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
          <Button
            variant="primary"
            busy={busy}
            disabled={step === 1 ? !tile?.ok || !VERSION_RE.test(ver) : !!err2}
            onClick={next}
          >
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
                aria-checked={kind === t.id}
                onClick={() => {
                  setKind(t.id);
                  const firstOk = t.tiles.find((x) => x.ok);
                  setSw(firstOk?.id ?? t.tiles[0]?.id ?? '');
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
              aria-checked={false}
              disabled
              title="Comes with Marketplace presets"
            >
              <span className="tile" style={{ background: 'hsl(330 50% 50%/.22)' }}>
                <Icon name="store" size={18} />
              </span>
              <span className="grow">
                <b>A preset</b>
                <small>Comes with Marketplace v2</small>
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
                  <small>Latest build</small>
                </span>
              </div>
              <dl>
                <dt>Type</dt>
                <dd>{type?.label}</dd>
                <dt>Java</dt>
                <dd>{javaFor(ver)}</dd>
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
          {step === 1 ? (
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
                    disabled={!t.ok}
                    onClick={() => setSw(t.id)}
                  >
                    <span className={sw === t.id ? 'rad on' : 'rad'} />
                    <b>{t.label}</b>
                    <small>{t.ok ? t.hint : 'Not on this server’s installer yet'}</small>
                    <span className="tg2">{t.takes}</span>
                  </button>
                ))}
              </div>
              <div className="sws-vp">
                <div className="hd2">
                  <b>{softwareLabel(sw)} versions</b>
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
                <div className="swp-v" role="listbox" aria-label={`${softwareLabel(sw)} versions`}>
                  {custom ? (
                    <button
                      type="button"
                      role="option"
                      aria-selected={ver === custom}
                      onClick={() => setVer(custom)}
                    >
                      <span>
                        {custom} <small>typed</small>
                      </span>
                      <span />
                      <span>{ver === custom ? <Icon name="check" size={14} /> : null}</span>
                    </button>
                  ) : null}
                  {versions.map((v, k) => (
                    <button
                      key={v}
                      type="button"
                      role="option"
                      aria-selected={ver === v}
                      onClick={() => setVer(v)}
                    >
                      <span>
                        {v} <small>Java {javaFor(v)}</small>
                      </span>
                      {k === 0 && !find ? <span className="chip">Latest</span> : <span />}
                      <span>{ver === v ? <Icon name="check" size={14} /> : null}</span>
                    </button>
                  ))}
                  {chan === 'snap' && !custom ? (
                    <div className="hint" style={{ padding: '8px 10px' }}>
                      Type a snapshot id (like 25w46a) in Find a version. Snapshots can break worlds: try them
                      on a copy.
                    </div>
                  ) : null}
                </div>
                <div className="swp-b">
                  <span className="lb">
                    {kind === 'modded' ? 'Loader' : kind === 'vanilla' ? 'Jar' : 'Build'}
                  </span>
                  <span className="mono">{kind === 'vanilla' ? `server.jar · ${ver}` : 'Latest stable'}</span>
                  <span className="hint">The installer fetches it and checks its hash.</span>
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
                  <dd>{pickLine} · latest build</dd>
                  <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                    Edit
                  </Button>
                </div>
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
                    running ? 'Stop the server and save the worlds' : null,
                    copyList.length
                      ? `Copy ${copyList.length} ${copyList.length === 1 ? 'item' : 'items'} from ${activeName}`
                      : null,
                    `Make the folder and download ${pickLine}`,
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

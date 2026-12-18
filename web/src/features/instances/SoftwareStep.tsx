// The software step every "make something that runs Minecraft" wizard shares (owner, 2026-11-17: one create-server
// wizard for admins and self-serve, the same as InstanceWizard): the type rail (Plugins, Modded, Vanilla, Proxy, or
// start from a preset / Import), the curated software tiles, Releases / Snapshots with dates from MCJars, the build,
// "What runs here", and the "Your pick" column for later steps. State lives in `useSoftwareChoice`; the wizards
// (InstanceWizard, NewServerDialog, admin CreateServer) render the pieces inside their own `.iw` layout.

import { bytes } from '@h0/core/format';
import type { SoftwareKind } from '@h0/core/instances';
import { javaFor, memoryNeedMiB, memoryWarning } from '@h0/core/instances';
import { softwareLogo } from '@h0/core/logos';
import { getPreset, listPresets, type PresetCard } from '@h0/core/marketPresets';
import { Button, CheckField, Icon, type IconName, Segmented, Select } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { shortDate, swName, useMcBuilds, useMcTypes, useMcVersions } from './mcjarsQueries';

type Tile = { id: string; label: string; hint: string; takes: string };
export const TYPES: {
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
      { id: 'paper', label: 'Paper', hint: 'Fast, runs Bukkit and Spigot plugins', takes: 'Most plugins' },
      { id: 'purpur', label: 'Purpur', hint: 'Paper plus extra gameplay settings', takes: 'Paper plugins' },
      { id: 'folia', label: 'Folia', hint: 'Splits the world across CPU cores', takes: 'Few plugins' },
      { id: 'spigot', label: 'Spigot', hint: 'The original, slower than Paper', takes: 'Bukkit plugins' },
    ],
  },
  {
    id: 'modded',
    label: 'Modded',
    small: 'Fabric, NeoForge, Forge, Quilt',
    icon: 'box',
    hue: 30,
    tiles: [
      { id: 'fabric', label: 'Fabric', hint: 'Light loader, quick to update', takes: 'Fabric mods' },
      { id: 'neoforge', label: 'NeoForge', hint: 'The modern Forge', takes: 'NeoForge mods' },
      { id: 'forge', label: 'Forge', hint: 'The classic loader, big modpacks', takes: 'Forge mods' },
      { id: 'quilt', label: 'Quilt', hint: 'Fabric-compatible fork', takes: 'Most Fabric mods' },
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
      },
      { id: 'bungeecord', label: 'BungeeCord', hint: 'The classic proxy', takes: 'Bungee plugins' },
      { id: 'waterfall', label: 'Waterfall', hint: 'End of life', takes: 'Bungee plugins' },
    ],
  },
];
export const CAPS: Record<SoftwareKind, { t: string; s: 'ok' | 'no' | 'wn' }[]> = {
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
type Source = 'type' | 'preset' | 'import';

/** Imports larger than this are refused before uploading (the server's disk is the real limit). */
export const IMPORT_MAX = 8 * 1024 ** 3;

export type SoftwareChoice = ReturnType<typeof useSoftwareChoice>;

/**
 * The software step's state. `presetSlug` opens on that marketplace preset; `onPreset` lets the wizard take the
 * preset's name.
 */
export function useSoftwareChoice(
  open: boolean,
  o: {
    presetSlug?: string;
    onPreset?: (p: PresetCard) => void;
    /** a modpack's loader and Minecraft version: chosen once when they're known (the item page's Set up) */
    pack?: { software: string; version: string } | null;
  } = {},
) {
  const [kind, setKind] = useState<SoftwareKind>('plugins');
  const [preset, setPreset] = useState<PresetCard | null>(null);
  const [source, setSource] = useState<Source>(o.presetSlug ? 'preset' : 'type');
  const [zip, setZip] = useState<File | null>(null);
  // Import: a zip uploaded here, or a folder the person uploads over SFTP into the new instance after Create
  const [importVia, setImportVia] = useState<'zip' | 'sftp'>('zip');
  // Vanilla snapshots: start with a copy of the active world, on by default (README)
  const [copyWorld, setCopyWorld] = useState(true);
  const [sw, setSw] = useState('paper');
  const [ver, setVer] = useState('');
  const [buildId, setBuildId] = useState<number | null>(null);
  const [find, setFind] = useState('');
  const [chan, setChan] = useState<'rel' | 'snap'>('rel');
  const fromPreset = source === 'preset';
  const mc = useMcTypes(open);
  const mcType = mc.data?.find((t) => t.slug === sw) ?? null;
  // a tile is offered when MCJars has it (Waterfall is end of life and stays greyed)
  const can = (id: string) => !!mc.data?.some((t) => t.slug === id && !t.deprecated);
  const type = TYPES.find((t) => t.id === kind) ?? TYPES[0];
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
  const versions = allVers.filter(
    (v) => (chan === 'snap' ? v.snapshot : !v.snapshot) && v.id.includes(find.trim()),
  );
  const newestRel = allVers.find((v) => !v.snapshot)?.id;
  const presets = useQuery({
    queryKey: ['market', 'presets', 'wizard'],
    queryFn: () => listPresets({ kind: 'preset', sort: 'popular' }),
    enabled: open && fromPreset,
    staleTime: 60_000,
    retry: false,
  });
  const linkedPreset = useQuery({
    queryKey: ['market', 'presets', 'detail', o.presetSlug],
    queryFn: () => getPreset(o.presetSlug ?? ''),
    enabled: open && fromPreset && !!o.presetSlug,
    staleTime: 60_000,
    retry: false,
  });
  const listed = (presets.data?.presets ?? []).filter((p) => p.kind === 'preset');
  const linked = linkedPreset.data ?? listed.find((p) => p.slug === o.presetSlug);
  const presetList = linked ? [linked, ...listed.filter((p) => p.slug !== linked.slug)] : listed;
  const onPreset = useRef(o.onPreset);
  onPreset.current = o.onPreset;
  const pickPreset = (p: PresetCard) => {
    setPreset(p);
    const t = mc.data?.find((x) => x.slug === p.software);
    if (t) setKind(t.kind);
    setSw(p.software);
    setVer(p.version);
    setBuildId(null);
    onPreset.current?.(p);
  };
  // arriving from the marketplace: choose that preset once the lists load
  const packDone = useRef('');
  const packKey = o.pack ? `${o.pack.software}@${o.pack.version}` : '';
  if (open && o.pack && mc.data && packDone.current !== packKey) {
    packDone.current = packKey;
    const t = mc.data.find((x) => x.slug === o.pack?.software);
    if (t) {
      setSource('type');
      setPreset(null);
      setKind(t.kind);
      setSw(t.slug);
      setVer(o.pack.version);
      setBuildId(null);
    }
  }
  const wanted = o.presetSlug && !preset ? presetList.find((p) => p.slug === o.presetSlug) : undefined;
  if (open && fromPreset && wanted && mc.data) pickPreset(wanted);
  const presetReady = !!preset && !!mc.data?.some((t) => t.slug === preset.software);
  const ready = fromPreset
    ? presetReady && !!verObj && !!buildObj
    : !!tile &&
      can(tile.id) &&
      !!verObj &&
      !!buildObj &&
      (source !== 'import' || importVia === 'sftp' || !!zip);
  const pickLine = `${swName(mc.data, sw)} ${ver}`;
  const buildLine = buildObj ? `build ${buildObj.name || buildObj.number}` : 'newest build';

  const chooseType = (id: SoftwareKind) => {
    setSource((x) => (x === 'import' ? 'import' : 'type'));
    setPreset(null);
    setKind(id);
    const t = TYPES.find((x) => x.id === id);
    const firstOk = t?.tiles.find((x) => can(x.id));
    setSw(firstOk?.id ?? t?.tiles[0]?.id ?? '');
    setVer('');
    setBuildId(null);
  };
  const chooseSource = (s: Source) => {
    setSource(s);
    setPreset(null);
    if (s !== 'import') setZip(null);
    if (s === 'preset') {
      setVer('');
      setBuildId(null);
    }
  };
  const reset = () => {
    packDone.current = '';
    setFind('');
    setSource('type');
    setPreset(null);
    setZip(null);
    setImportVia('zip');
    setCopyWorld(true);
  };
  return {
    kind,
    type,
    sw,
    setSw,
    ver,
    setVer,
    setBuildId,
    find,
    setFind,
    chan,
    setChan,
    source,
    fromPreset,
    importing: source === 'import',
    zip,
    setZip,
    importVia: source === 'import' ? importVia : null,
    setImportVia,
    /** Vanilla snapshot: copy the active world into the new instance */
    snapCopy: sw === 'vanilla' && !!verObj?.snapshot && copyWorld,
    copyWorld,
    setCopyWorld,
    preset,
    mc,
    mcType,
    can,
    vq,
    verObj,
    bq,
    buildObj,
    java,
    versions,
    newestRel,
    presets,
    presetList,
    pickPreset,
    ready,
    pickLine,
    buildLine,
    chooseType,
    chooseSource,
    reset,
  };
}

/** The left rail on step 1: server types, then "Or start from" a preset (and Import where the wizard allows it). */
export function SoftwareRail({ c, allowImport }: { c: SoftwareChoice; allowImport?: boolean }) {
  return (
    <div className="iw-types" role="radiogroup" aria-label="Server type">
      <span className="hint">Server type</span>
      {TYPES.map((t) => (
        <button
          key={t.id}
          type="button"
          className="iw-t"
          role="radio"
          aria-checked={!c.fromPreset && c.kind === t.id}
          onClick={() => c.chooseType(t.id)}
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
        aria-checked={c.fromPreset}
        onClick={() => c.chooseSource('preset')}
      >
        <span className="tile" style={{ background: 'hsl(330 50% 50%/.22)' }}>
          <Icon name="store" size={18} />
        </span>
        <span className="grow">
          <b>A preset</b>
          <small>Software, add-ons and settings in one go</small>
        </span>
      </button>
      {allowImport ? (
        <button
          type="button"
          className="iw-t"
          role="radio"
          aria-checked={c.importing}
          onClick={() => c.chooseSource(c.importing ? 'type' : 'import')}
        >
          <span className="tile" style={{ background: 'hsl(190 50% 50%/.22)' }}>
            <Icon name="upload" size={18} />
          </span>
          <span className="grow">
            <b>Import</b>
            <small>A zip, or a folder over SFTP</small>
          </span>
        </button>
      ) : null}
    </div>
  );
}

/** The "Your pick" column on the later steps. */
export function PickColumn({ c, onChange }: { c: SoftwareChoice; onChange: () => void }) {
  return (
    <div className="nw-pick">
      <span className="hint">Your pick</span>
      <div className="nw-pc">
        <div className="h">
          <span className="tile">
            <Icon name={c.importing ? 'upload' : (c.type?.icon ?? 'box')} size={18} />
          </span>
          <span>
            <b>{c.pickLine}</b>
            <small>{c.buildLine}</small>
          </span>
        </div>
        <dl>
          <dt>Type</dt>
          <dd>{c.type?.label}</dd>
          <dt>Java</dt>
          <dd>{c.java}</dd>
          {c.zip ? (
            <>
              <dt>Import</dt>
              <dd className="h0-cp-trunc">{c.zip.name}</dd>
            </>
          ) : null}
        </dl>
        <Button variant="ghost" size="sm" icon="arrl" onClick={onChange}>
          Change software
        </Button>
      </div>
      <div className="nw-pc">
        <small>Runs here</small>
        <span className="sws-note">
          <Icon name="check" size={12} />
          {CAPS[c.kind]
            .filter((x) => x.s === 'ok')
            .map((x) => x.t)
            .join(' · ')}
        </span>
      </div>
    </div>
  );
}

export interface SftpInfo {
  host: string;
  port: number;
  username: string;
}

/** " About 6 GiB of memory." plus ", more than the plan's 4" when the estimate is over it. */
function memLine(c: SoftwareChoice, planMiB?: number) {
  if (!c.verObj) return '';
  const need = memoryNeedMiB(c.sw, c.ver, c.kind === 'modded' ? 20 : 10);
  const warn = planMiB ? memoryWarning(need, planMiB) : null;
  return warn
    ? ` ${warn}: it may run slowly.`
    : ` About ${need >= 1024 ? `${need / 1024} GiB` : `${need} MiB`} of memory.`;
}

function ImportDrop({ c, sftp }: { c: SoftwareChoice; sftp: SftpInfo | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const take = (f: File | undefined) => {
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) return setErr('Pick a .zip file.');
    if (f.size > IMPORT_MAX)
      return setErr(`That zip is ${bytes(f.size)}; the limit is ${bytes(IMPORT_MAX)}.`);
    setErr(null);
    c.setZip(f);
  };
  const via = sftp ? (
    <Segmented
      label="How to bring it"
      value={c.importVia ?? 'zip'}
      onChange={(v) => {
        c.setImportVia(v);
        if (v === 'sftp') c.setZip(null);
      }}
      options={[
        { value: 'zip', label: 'A zip' },
        { value: 'sftp', label: 'A folder over SFTP' },
      ]}
    />
  ) : null;
  if (sftp && c.importVia === 'sftp')
    return (
      <div className="fl" style={{ gap: 6 }}>
        <span className="h0-lbl">Your server folder</span>
        {via}
        <div className="fm-sftp">
          <div className="r2">
            <small>Host</small>
            <code className="mono">
              sftp://{sftp.host}:{sftp.port}
            </code>
          </div>
          <div className="r2">
            <small>Username</small>
            <code className="mono">{sftp.username}</code>
          </div>
        </div>
        <span className="hint">
          Create makes the new instance folder with the software below. Then upload your server folder’s
          contents into it with any SFTP app (your panel password signs in). Big folders are fine.
        </span>
      </div>
    );
  return (
    <div className="fl" style={{ gap: 6 }}>
      <span className="h0-lbl">Your server folder</span>
      {via}
      <button
        type="button"
        className={`h0-iw-drop${over ? ' over' : ''}${c.zip ? ' has' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
      >
        <Icon name={c.zip ? 'check' : 'upload'} size={20} />
        <span className="grow">
          <b>{c.zip ? c.zip.name : 'Drop a .zip here, or click to choose'}</b>
          <small>
            {c.zip
              ? `${bytes(c.zip.size)} · click to pick another`
              : 'Zip the whole server folder: worlds, plugins or mods, configs.'}
          </small>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        aria-label="Zip to import"
        onChange={(e) => take(e.target.files?.[0])}
      />
      <span className="hint" role={err ? 'alert' : undefined}>
        {err ?? 'Then pick the software it runs below: its jar is downloaded fresh, everything else is kept.'}
      </span>
    </div>
  );
}

/**
 * The step-1 main column: the preset grid, or (Import's drop zone and) the software tiles, versions and build.
 * `like` marks the version the active instance runs ("Like Survival").
 */
export function SoftwareMain({
  c,
  like,
  sftp,
  planMiB,
  extras,
}: {
  c: SoftwareChoice;
  like?: { version: string; name: string } | null;
  /** Import › A folder over SFTP: where to upload (InstanceWizard only) */
  sftp?: SftpInfo | null;
  /** the plan's memory in MiB (0 = unlimited), for the "Needs 6 GiB, plan has 4" estimate */
  planMiB?: number;
  /** InstanceWizard: "Or start from a modpack" and Vanilla's "Start with a copy of the active world" */
  extras?: { activeWorld: boolean };
}) {
  const { mc, vq, bq, type, sw, ver, buildObj, preset, chan, find } = c;
  const buildSelect = (empty: string) => (
    <Select
      label="Build"
      value={buildObj ? String(buildObj.id) : ''}
      onChange={(v) => c.setBuildId(Number(v))}
      disabled={!bq.data?.length}
      placeholder={bq.isFetching || vq.isFetching ? 'Loading…' : empty}
      options={(bq.data ?? []).slice(0, 50).map((b, i) => ({
        value: String(b.id),
        label: `${b.name || `#${b.number}`}${i === 0 ? ' · newest' : ''}`,
        aside: shortDate(b.created),
      }))}
    />
  );
  if (c.fromPreset)
    return (
      <>
        <div className="sws-sw n3" role="radiogroup" aria-label="Presets">
          {c.presetList.slice(0, 12).map((p) => {
            const ok = !!mc.data?.some((t) => t.slug === p.software);
            return (
              <button
                key={p.id}
                type="button"
                className={preset?.id === p.id ? 'pk on' : 'pk'}
                role="radio"
                aria-checked={preset?.id === p.id}
                disabled={!ok && !mc.isPending}
                onClick={() => c.pickPreset(p)}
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
        {c.presets.isPending ? (
          <span className="hint">Loading presets…</span>
        ) : (c.presets.isError || c.presets.data === null) && !c.presetList.length ? (
          <span className="hint">
            Presets need the marketplace on this panel. Pick a server type instead.
          </span>
        ) : !c.presetList.length ? (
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
              {buildSelect('Not on MCJars')}
              <span className="hint">
                {vq.data && !c.verObj
                  ? `MCJars has no ${preset.version} for ${swName(mc.data, preset.software)}.`
                  : 'Then its add-ons, settings and world are added.'}
              </span>
            </div>
          </div>
        ) : null}
      </>
    );
  return (
    <>
      {c.importing ? <ImportDrop c={c} sftp={sftp ?? null} /> : null}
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
            disabled={!c.can(t.id)}
            onClick={() => {
              c.setSw(t.id);
              c.setVer('');
              c.setBuildId(null);
            }}
          >
            <span className={sw === t.id ? 'rad on' : 'rad'} />
            <b>
              {softwareLogo(t.id) ? (
                <img className="h0-logo" src={softwareLogo(t.id) ?? ''} alt="" width={16} height={16} />
              ) : null}
              {t.label}
            </b>
            <small>
              {c.can(t.id) || mc.isPending ? t.hint : mc.isError ? 'MCJars is unreachable' : 'End of life'}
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
              onChange={(e) => c.setFind(e.target.value)}
            />
          </div>
          <div className="tl" role="tablist" aria-label="Channel">
            <button
              type="button"
              className={chan === 'rel' ? 'on' : ''}
              role="tab"
              aria-selected={chan === 'rel'}
              onClick={() => c.setChan('rel')}
            >
              Releases
            </button>
            <button
              type="button"
              className={chan === 'snap' ? 'on' : ''}
              role="tab"
              aria-selected={chan === 'snap'}
              onClick={() => c.setChan('snap')}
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
          {c.versions.slice(0, 200).map((v) => (
            <button
              key={v.id}
              type="button"
              role="option"
              aria-selected={ver === v.id}
              onClick={() => {
                c.setVer(v.id);
                c.setBuildId(null);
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
              ) : v.id === c.newestRel && !find ? (
                <span className="chip">Latest</span>
              ) : like && like.version === v.id ? (
                <span className="chip">Like {like.name}</span>
              ) : (
                <span />
              )}
              <span>{ver === v.id ? <Icon name="check" size={14} /> : null}</span>
            </button>
          ))}
          {vq.isPending && c.mcType ? (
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
          ) : !c.versions.length && c.mcType ? (
            <div className="hint" style={{ padding: '8px 10px' }}>
              {find
                ? `No version matches “${find}”.`
                : chan === 'snap'
                  ? 'No snapshots right now.'
                  : 'No versions.'}
            </div>
          ) : null}
          {chan === 'snap' && c.versions.length ? (
            <div className="hint" style={{ padding: '8px 10px' }}>
              Snapshots are test versions and can break worlds: try them on a copy.
            </div>
          ) : null}
        </div>
        <div className="swp-b">
          <span className="lb">Build</span>
          {buildSelect('Pick a version')}
          <span className="hint">
            From MCJars. Java {c.java}.{memLine(c, planMiB)}
          </span>
        </div>
      </div>
      <div className="fl" style={{ gap: 6 }}>
        <span className="h0-lbl" id="iw-caps">
          What runs here
        </span>
        <div className="iw-caps" role="group" aria-labelledby="iw-caps">
          {CAPS[c.kind].map((x) => (
            <span key={x.t} className={`cmp ${x.s}`}>
              <Icon name={CAP_ICON[x.s]} size={13} />
              {x.t}
              <span className="sr">
                {x.s === 'ok' ? ' (yes)' : x.s === 'no' ? ' (no)' : ' (with an add-on)'}
              </span>
            </span>
          ))}
        </div>
      </div>
      {extras && c.kind === 'modded' && !c.importing ? (
        <div className="frow">
          <div className="fl2">
            <b>Or start from a modpack</b>
            <small>Pick one in the marketplace and press Set up: the loader and version fill in.</small>
          </div>
          <div className="ctl">
            <Link className="pbtn ol btn-sm" to="/market" search={{ category: 'modpack' } as never}>
              <Icon name="store" size={13} />
              Browse modpacks
            </Link>
          </div>
        </div>
      ) : null}
      {extras?.activeWorld && c.sw === 'vanilla' && c.verObj?.snapshot ? (
        <CheckField
          checked={c.copyWorld}
          onChange={c.setCopyWorld}
          title="Start with a copy of the active world"
          description="A snapshot can break a world it opens, so it gets its own copy and the real one stays safe."
        />
      ) : null}
    </>
  );
}

/** The step header every wizard shares (`.steps` inside `.iw-main`). */
export function WizardSteps({ labels, step }: { labels: string[]; step: number }) {
  return (
    <div className="steps">
      {labels.map((l, k) => (
        <div key={l} className={step === k + 1 ? 'stp on' : step > k + 1 ? 'stp done' : 'stp'}>
          <b>{step > k + 1 ? <Icon name="check" size={12} /> : k + 1}</b>
          {l}
        </div>
      ))}
    </div>
  );
}

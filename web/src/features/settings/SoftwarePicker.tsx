// The design system SoftwarePicker (`.pop.swp`) on live MCJars data (owner, 2026-11-17): a Select-style trigger
// showing what runs now, then type tabs (Plugins, Modded, Vanilla, Proxy) over the software list, and on the right
// Find a version, Releases / Snapshots, version rows with dates and chips (Latest, Your worlds, Experimental,
// Can't open your worlds), the Build Select and a footer that says what will change, with Cancel and a primary
// naming the result ("Use build 233", "Try snapshot 25w46a", "Use Paper 1.21.4").
// Kept simple for everyone: the well-known software shows first and the rest sits behind "More software"; versions
// older than the worlds are hidden behind one quiet line. `allowed` limits the choice (a stock egg runs only its own
// software); the others show greyed.

import type { SoftwareKind } from '@h0/core/instances';
import { softwareLogo } from '@h0/core/logos';
import type { McBuildRow, McType, McVersion } from '@h0/core/mcjars';
import { Button, Icon, type IconName, Popover, Select } from '@h0/ds';
import { useState } from 'react';
import { shortDate, useMcBuilds, useMcTypes, useMcVersions } from '@/features/instances/mcjarsQueries';

const TYPES: { id: SoftwareKind; label: string; icon: IconName }[] = [
  { id: 'plugins', label: 'Plugins', icon: 'plug' },
  { id: 'modded', label: 'Modded', icon: 'box' },
  { id: 'vanilla', label: 'Vanilla', icon: 'home' },
  { id: 'proxy', label: 'Proxy', icon: 'layers' },
];
/** One short line per well-known software (MCJars' own descriptions are long). */
const SHORT: Record<string, string> = {
  paper: 'Fast, runs Bukkit plugins',
  purpur: 'Paper with more options',
  folia: 'Paper for huge player counts',
  spigot: 'The classic plugin server',
  fabric: 'Light, updates first',
  forge: 'The original mod loader',
  neoforge: 'Modern Forge mods',
  quilt: 'Fabric-compatible loader',
  vanilla: 'Mojang’s own server',
  velocity: 'Links servers together',
  bungeecord: 'The classic proxy',
};
const tile = (label: string) => (label.length > 1 ? label[0] + (label[1] ?? '').toLowerCase() : label);

/** -1, 0 or 1 comparing dotted release ids numerically (1.21.10 > 1.21.4). */
export function cmpVersion(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export interface SwNow {
  /** instance.json `software` (MCJars type in lower case) */
  software: string;
  version: string;
  /** the installed build's name ("#232"), when known */
  build?: string | null;
}

export interface SwChoice {
  type: McType;
  version: McVersion;
  build: McBuildRow;
  /** the newest build of that version */
  newest: boolean;
}

const LOST: Record<SoftwareKind, string> = {
  modded: 'mods',
  plugins: 'plugins',
  vanilla: 'datapacks',
  proxy: 'proxy plugins',
};

/** What the footer says will happen, in plain words. */
export function changeHint(
  nowKind: SoftwareKind | null,
  now: SwNow,
  next: { kind: SoftwareKind; name: string; software: string; version: string; snapshot: boolean },
  worlds: string | null,
): { text: string; warn: boolean } {
  if (next.snapshot)
    return { text: 'Worlds opened on a snapshot can’t go back. A backup is made first.', warn: true };
  if (nowKind && nowKind !== next.kind)
    return {
      text: `Your ${LOST[nowKind]} won’t load on ${next.name}. Worlds stay; a newer version upgrades them for good.`,
      warn: true,
    };
  const newer = worlds && next.kind !== 'proxy' && cmpVersion(next.version, worlds) > 0;
  if (next.software !== now.software)
    return {
      text: `Swaps to ${next.name}. Worlds and ${nowKind ? LOST[nowKind] : 'files'} stay.${newer ? ' Worlds upgrade and can’t go back.' : ''}`,
      warn: !!newer,
    };
  if (next.version === now.version) return { text: 'Swaps the jar. Worlds and plugins stay.', warn: false };
  return newer
    ? {
        text: 'Worlds upgrade to the new version and can’t go back. A backup first is a good idea.',
        warn: true,
      }
    : { text: 'Installs it in place. Worlds and plugins stay.', warn: false };
}

export function SoftwarePicker({
  now,
  worlds,
  allowed,
  allowSnapshots = true,
  fresh = false,
  triggerLabel,
  doneHint,
  busy,
  disabled,
  onApply,
}: {
  now: SwNow;
  /** the version the worlds were saved with (versions below can't open them) */
  worlds: string | null;
  /** which software this server can switch to */
  allowed: (t: McType) => boolean;
  allowSnapshots?: boolean;
  /** nothing is installed yet (a new server): the footer says what gets set up instead of what changes */
  fresh?: boolean;
  triggerLabel: string;
  /** added to the footer: when it takes effect */
  doneHint: string;
  busy?: boolean;
  disabled?: boolean;
  onApply: (c: SwChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const types = useMcTypes(open || !!now.software);
  const all = types.data ?? [];
  const current = all.find((t) => t.slug === now.software) ?? null;
  const [kind, setKind] = useState<SoftwareKind>('plugins');
  const [sw, setSw] = useState<string | null>(null);
  const [ver, setVer] = useState<string | null>(null);
  const [build, setBuild] = useState<number | null>(null);
  const [chan, setChan] = useState<'rel' | 'snap'>('rel');
  const [find, setFind] = useState('');
  const [more, setMore] = useState(false);
  const type = all.find((t) => t.id === sw) ?? null;
  const versions = useMcVersions(open ? (type?.id ?? null) : null);
  const builds = useMcBuilds(open ? (type?.id ?? null) : null, ver);
  const reset = () => {
    setKind(current?.kind ?? 'plugins');
    setSw(current?.id ?? null);
    setVer(now.version || null);
    setBuild(null);
    setChan('rel');
    setFind('');
    setMore(!!current && current.group === 'miscellaneous');
  };

  const ofKind = all.filter((t) => t.kind === kind && (!t.deprecated || t.id === current?.id));
  const main = ofKind.filter((t) => t.group !== 'miscellaneous' || t.id === current?.id);
  const extra = ofKind.filter((t) => !main.includes(t));
  const list = more ? ofKind : main;
  const isProxy = type?.kind === 'proxy';
  const tooOld = (v: McVersion) => !isProxy && !!worlds && !v.snapshot && cmpVersion(v.id, worlds) < 0;
  const vs = versions.data ?? [];
  const inChan = vs.filter((v) => (chan === 'snap' ? v.snapshot : !v.snapshot));
  const older = inChan.filter(tooOld).length;
  const shown = inChan.filter((v) => !tooOld(v) && v.id.includes(find.trim()));
  const newestRel = vs.find((v) => !v.snapshot)?.id;
  const verObj = vs.find((v) => v.id === ver) ?? null;
  const bl = builds.data ?? [];
  const buildObj = bl.find((b) => b.id === build) ?? bl[0] ?? null;
  const sameSw = type?.slug === now.software;
  const installedBuild = sameSw && ver === now.version ? now.build : null;
  const same =
    sameSw &&
    ver === now.version &&
    !!buildObj &&
    (!now.build || now.build === buildObj.name || now.build === String(buildObj.number));
  const ok =
    !!type &&
    allowed(type) &&
    !!verObj &&
    !!buildObj &&
    !tooOld(verObj) &&
    !same &&
    !busy &&
    !builds.isFetching;
  const hint =
    fresh && type && verObj
      ? { text: `${type.name} ${verObj.id} is set up as the first instance.`, warn: verObj.snapshot }
      : type && verObj
        ? changeHint(
            current?.kind ?? null,
            now,
            {
              kind: type.kind,
              name: type.name,
              software: type.slug,
              version: verObj.id,
              snapshot: verObj.snapshot,
            },
            worlds,
          )
        : null;
  const primary = !type
    ? 'Pick software'
    : !verObj
      ? 'Pick a version'
      : verObj.snapshot && !fresh
        ? `Try snapshot ${verObj.id}`
        : sameSw && ver === now.version && buildObj
          ? `Use build ${buildObj.number ?? buildObj.name}`
          : `Use ${type.name} ${verObj.id}`;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset();
      }}
      label="Choose software"
      className="swp"
      trigger={
        <button
          type="button"
          className="strig"
          aria-haspopup="dialog"
          disabled={disabled}
          style={{ width: '100%' }}
        >
          <span className="mono">{triggerLabel}</span>
          <Icon name="chev" size={16} />
        </button>
      }
    >
      {types.isError ? (
        <div className="swp-ft" style={{ padding: 16 }}>
          <span className="hint">
            Couldn’t load the software list from MCJars. {(types.error as Error).message}
          </span>
          <Button variant="outline" size="sm" onClick={() => void types.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="swp-g">
          <div className="swp-l2">
            <div className="swp-f" role="tablist" aria-label="Type">
              {TYPES.map((t) => {
                const has = all.some((x) => x.kind === t.id && allowed(x));
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={kind === t.id}
                    disabled={!types.isPending && !has}
                    title={has || types.isPending ? undefined : 'This server can’t run it'}
                    onClick={() => {
                      setKind(t.id);
                      setMore(false);
                      const first = all.find(
                        (x) => x.kind === t.id && allowed(x) && x.group !== 'miscellaneous' && !x.deprecated,
                      );
                      setSw(first?.id ?? null);
                      setVer(null);
                      setBuild(null);
                    }}
                  >
                    <Icon name={t.icon} size={16} />
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div className="swp-l" role="listbox" aria-label="Software" aria-busy={types.isPending}>
              {types.isPending ? (
                <span className="hint" style={{ padding: 10 }}>
                  Loading…
                </span>
              ) : null}
              {list.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="option"
                  aria-selected={sw === x.id}
                  aria-disabled={!allowed(x) || undefined}
                  title={allowed(x) ? undefined : 'This server can’t run it'}
                  onClick={() => {
                    if (!allowed(x)) return;
                    setSw(x.id);
                    setVer(x.slug === now.software ? now.version || null : null);
                    setBuild(null);
                  }}
                >
                  <span className="t">
                    {softwareLogo(x.id) || x.icon ? (
                      <img
                        src={softwareLogo(x.id) ?? x.icon ?? ''}
                        alt=""
                        width={18}
                        height={18}
                        loading="lazy"
                      />
                    ) : (
                      tile(x.name)
                    )}
                  </span>
                  <span>
                    <b>{x.name}</b>
                    <small>
                      {x.experimental ? 'Experimental · ' : ''}
                      {SHORT[x.slug] ?? x.description}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            {extra.length && !more ? (
              <button type="button" className="h0-swmore" onClick={() => setMore(true)}>
                <span className="t">
                  <Icon name="plus" size={14} />
                </span>
                <span>
                  <b>More software</b>
                  <small>{extra.map((x) => x.name).join(', ')}</small>
                </span>
              </button>
            ) : null}
          </div>
          <div className="swp-r">
            <div className="hd2">
              <div className="spill">
                <Icon name="search" size={16} />
                <input
                  placeholder="Find a version"
                  aria-label="Find a version"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
              </div>
              <div className="tl" role="tablist">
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
                  disabled={!allowSnapshots}
                  title={allowSnapshots ? undefined : 'This server can’t run test versions'}
                  onClick={() => setChan('snap')}
                >
                  Snapshots
                </button>
              </div>
            </div>
            <div
              className="swp-v"
              role="listbox"
              aria-label={type ? `${type.name} versions` : 'Versions'}
              aria-busy={versions.isFetching}
            >
              {shown.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="option"
                  aria-selected={ver === v.id}
                  onClick={() => {
                    setVer(v.id);
                    setBuild(null);
                  }}
                >
                  <span>
                    {v.id} <small>{shortDate(v.created)}</small>
                  </span>
                  {worlds === v.id && !isProxy ? (
                    <span className="chip">Your worlds</span>
                  ) : v.snapshot ? (
                    <span className="chip exp">
                      <span className="dot warn" />
                      Experimental
                    </span>
                  ) : v.id === newestRel && !find ? (
                    <span className="chip">Latest</span>
                  ) : (
                    <span />
                  )}
                  <span>{ver === v.id ? <Icon name="check" size={14} /> : null}</span>
                </button>
              ))}
              {older && !find ? (
                <span className="hint" style={{ padding: '8px 10px' }}>
                  {older} older version{older === 1 ? '' : 's'} can’t open your worlds, so they’re hidden.
                </span>
              ) : null}
              {!type ? (
                <span className="hint" style={{ padding: 10 }}>
                  Pick a software on the left.
                </span>
              ) : versions.isPending ? (
                <span className="hint" style={{ padding: 10 }}>
                  Loading versions…
                </span>
              ) : versions.isError ? (
                <span className="hint" style={{ padding: 10 }}>
                  Couldn’t load versions: {(versions.error as Error).message}
                </span>
              ) : shown.length ? null : (
                <span className="hint" style={{ padding: 10 }}>
                  {find
                    ? `No version matches “${find}”.`
                    : chan === 'snap'
                      ? `${type.name} has no snapshots right now.`
                      : 'No versions.'}
                </span>
              )}
            </div>
            {verObj ? (
              <div className="swp-b">
                <span className="lb">Build</span>
                <Select
                  label="Build"
                  value={buildObj ? String(buildObj.id) : ''}
                  onChange={(v) => setBuild(Number(v))}
                  disabled={!bl.length}
                  placeholder={builds.isPending ? 'Loading…' : 'No builds'}
                  options={bl.slice(0, 50).map((b, i) => ({
                    value: String(b.id),
                    label: `${b.name || `#${b.number}`}${i === 0 ? ' · newest' : ''}`,
                    aside: shortDate(b.created),
                  }))}
                />
                <span className="hint">
                  {installedBuild
                    ? `${installedBuild} is installed`
                    : bl.length > 1
                      ? `${bl.length} builds; the newest is picked`
                      : ''}
                </span>
              </div>
            ) : null}
            <div className="swp-ft">
              <span
                className="hint"
                style={hint?.warn && !same ? { color: 'var(--warn-text, var(--warn))' } : undefined}
              >
                {same
                  ? 'This is what runs now.'
                  : verObj && tooOld(verObj)
                    ? 'Your worlds were saved with a newer version.'
                    : hint
                      ? `${hint.text} ${doneHint}`
                      : 'Pick software and a version.'}
              </span>
              <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                busy={busy}
                disabled={!ok}
                onClick={() => {
                  if (!type || !verObj || !buildObj) return;
                  onApply({ type, version: verObj, build: buildObj, newest: buildObj.id === bl[0]?.id });
                  setOpen(false);
                }}
              >
                {primary}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Popover>
  );
}

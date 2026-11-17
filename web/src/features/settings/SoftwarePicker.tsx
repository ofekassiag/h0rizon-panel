// Settings › Software: the design system SoftwarePicker (`.pop.swp`): a Select-style trigger showing what runs now,
// then type tabs (Plugins, Modded, Vanilla, Proxy) over the software list, and on the right Find a version, Releases /
// Snapshots, version rows with chips (Latest, Your worlds, Can't open your worlds), the build row and a footer that
// says what will change, with Cancel and a primary naming the result. Only software the server can actually run is
// offered: every SOFTWARE choice on the H0rizon egg (its installer sets it up), just the egg's own software on a stock
// egg. Proxy and snapshots are not offered yet (DESIGN_GAPS).
import { SOFTWARE, type SoftwareKind, SUGGESTED_VERSIONS, softwareLabel } from '@h0/core/instances';
import { Button, Icon, type IconName, Popover } from '@h0/ds';
import { type ReactNode, useState } from 'react';

const TYPES: { id: SoftwareKind; label: string; icon: IconName }[] = [
  { id: 'plugins', label: 'Plugins', icon: 'plug' },
  { id: 'modded', label: 'Modded', icon: 'box' },
  { id: 'vanilla', label: 'Vanilla', icon: 'home' },
  { id: 'proxy', label: 'Proxy', icon: 'layers' },
];
const SHORT: Record<string, string> = {
  paper: 'Fast, Bukkit plugins',
  purpur: 'More gameplay settings',
  fabric: 'Light, updates first',
  vanilla: 'Mojang’s own server',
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
const kindOf = (sw: string) => SOFTWARE.find((x) => x.id === sw)?.kind ?? 'plugins';

export interface SwChoice {
  software: string;
  version: string;
}

/** What the footer says will happen, in plain words. */
export function changeHint(
  now: SwChoice,
  next: SwChoice,
  worlds: string | null,
): { text: string; warn: boolean } {
  if (kindOf(now.software) !== kindOf(next.software)) {
    const lost =
      kindOf(now.software) === 'modded'
        ? 'mods'
        : kindOf(now.software) === 'plugins'
          ? 'plugins'
          : 'datapacks';
    return {
      text: `Your ${lost} won’t load on ${softwareLabel(next.software)}. Worlds stay; a newer version upgrades them for good.`,
      warn: true,
    };
  }
  const newer = worlds && cmpVersion(next.version, worlds) > 0;
  if (next.software !== now.software)
    return {
      text: `Swaps ${softwareLabel(now.software)} for ${softwareLabel(next.software)}. Worlds and plugins stay.${newer ? ' Worlds upgrade and can’t go back.' : ''}`,
      warn: !!newer,
    };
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
  triggerLabel,
  build,
  doneHint,
  busy,
  disabled,
  onApply,
}: {
  /** what runs now */
  now: SwChoice;
  /** the version the worlds were saved with (versions below can't open them) */
  worlds: string | null;
  /** software ids this server can switch to */
  allowed: string[];
  triggerLabel: string;
  /** the build or loader row, when there is one */
  build?: ReactNode;
  /** added to the footer: when it takes effect */
  doneHint: string;
  busy?: boolean;
  disabled?: boolean;
  onApply: (c: SwChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<SoftwareKind>(kindOf(now.software));
  const [sw, setSw] = useState(now.software);
  const [ver, setVer] = useState(now.version);
  const [chan, setChan] = useState<'rel' | 'snap'>('rel');
  const [find, setFind] = useState('');
  const reset = () => {
    setType(kindOf(now.software));
    setSw(now.software);
    setVer(now.version);
    setChan('rel');
    setFind('');
  };
  const list = SOFTWARE.filter((x) => x.kind === type && allowed.includes(x.id));
  const all = [
    ...new Set([...(SUGGESTED_VERSIONS as readonly string[]), ...(now.version ? [now.version] : [])]),
  ].sort((a, b) => cmpVersion(b, a));
  const tooOld = (v: string) => !!worlds && cmpVersion(v, worlds) < 0;
  // versions older than the worlds are left out (one quiet note instead of a wall of red rows)
  const older = chan === 'rel' ? all.filter((v) => tooOld(v)).length : 0;
  const versions = chan === 'rel' ? all.filter((v) => !tooOld(v) && v.includes(find.trim())) : [];
  const same = sw === now.software && ver === now.version;
  const hint = changeHint(now, { software: sw, version: ver }, worlds);
  const ok = !same && !!ver && !tooOld(ver) && allowed.includes(sw);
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
      <div className="swp-g">
        <div className="swp-l2">
          <div className="swp-f" role="tablist" aria-label="Type">
            {TYPES.map((t) => {
              const has = SOFTWARE.some((x) => x.kind === t.id && allowed.includes(x.id));
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={type === t.id}
                  disabled={!has}
                  title={has ? undefined : t.id === 'proxy' ? 'Not offered yet' : 'This server can’t run it'}
                  onClick={() => {
                    setType(t.id);
                    const first = SOFTWARE.find((x) => x.kind === t.id && allowed.includes(x.id));
                    if (first) setSw(first.id);
                  }}
                >
                  <Icon name={t.icon} size={16} />
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="swp-l" role="listbox" aria-label="Software">
            {list.map((x) => (
              <button
                key={x.id}
                type="button"
                role="option"
                aria-selected={sw === x.id}
                onClick={() => setSw(x.id)}
              >
                <span className="t">{tile(x.label)}</span>
                <span>
                  <b>{x.label}</b>
                  <small>{SHORT[x.id] ?? x.hint}</small>
                </span>
              </button>
            ))}
          </div>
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
                onClick={() => setChan('snap')}
              >
                Snapshots
              </button>
            </div>
          </div>
          <div className="swp-v" role="listbox" aria-label={`${softwareLabel(sw)} versions`}>
            {versions.map((v, i) => (
              <button
                key={v}
                type="button"
                role="option"
                aria-selected={ver === v}
                aria-disabled={tooOld(v) || undefined}
                onClick={() => setVer(v)}
              >
                <span>{v}</span>
                {tooOld(v) ? (
                  <span className="chip">
                    <span className="dot error" />
                    Can’t open your worlds
                  </span>
                ) : worlds === v ? (
                  <span className="chip">Your worlds</span>
                ) : i === 0 && !find ? (
                  <span className="chip">Latest</span>
                ) : (
                  <span />
                )}
                <span>{ver === v ? <Icon name="check" size={16} /> : null}</span>
              </button>
            ))}
            {older && !find ? (
              <span className="hint" style={{ padding: '8px 10px' }}>
                {older} older version{older === 1 ? '' : 's'} can’t open your worlds, so they’re hidden.
              </span>
            ) : null}
            {chan === 'snap' ? (
              <span className="hint" style={{ padding: 10 }}>
                Test versions aren’t offered yet. Pick a release.
              </span>
            ) : versions.length ? null : (
              <span className="hint" style={{ padding: 10 }}>
                No version matches “{find}”.
              </span>
            )}
          </div>
          {build ? <div className="swp-b">{build}</div> : null}
          <div className="swp-ft">
            <span
              className="hint"
              style={hint.warn && !same ? { color: 'var(--warn-text, var(--warn))' } : undefined}
            >
              {same
                ? 'This is what runs now.'
                : tooOld(ver)
                  ? 'Your worlds were saved with a newer version.'
                  : `${hint.text} ${doneHint}`}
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
                onApply({ software: sw, version: ver });
                setOpen(false);
              }}
            >
              Use {softwareLabel(sw)} {ver}
            </Button>
          </div>
        </div>
      </div>
    </Popover>
  );
}

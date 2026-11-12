import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Kbd } from '@/components/shadcn/kbd';

/**
 * Keyboard shortcuts. One table drives both the handler in AppShell and the `?` help dialog, so the help
 * can't drift from what actually works. `g x` chords jump between sections of the current server.
 */
export const GO_KEYS: Record<string, { section: string; label: string }> = {
  c: { section: '', label: 'Console' },
  f: { section: 'files', label: 'Files' },
  b: { section: 'backups', label: 'Backups' },
  s: { section: 'schedules', label: 'Schedules' },
  p: { section: 'players', label: 'Players' },
  n: { section: 'network', label: 'Network' },
  u: { section: 'users', label: 'Users' },
  t: { section: 'startup', label: 'Startup' },
  a: { section: 'activity', label: 'Activity' },
  ',': { section: 'settings', label: 'Settings' },
};

export const SHORTCUT_HELP: { keys: string[]; what: string }[] = [
  { keys: ['?'], what: 'Show this list' },
  { keys: ['Ctrl', 'K'], what: 'Quick actions: jump to a server, page or action (also Ctrl + Space)' },
  { keys: ['Ctrl', 'B'], what: 'Show or hide the sidebar' },
  { keys: ['Alt', '1–9'], what: 'Open your 1st–9th server' },
  { keys: ['Alt', '←'], what: 'Back' },
  { keys: ['Alt', '→'], what: 'Forward' },
  { keys: ['Alt', 'M'], what: 'Marketplace' },
  { keys: ['Ctrl', 'A'], what: 'Files: select everything in the folder' },
  { keys: ['Ctrl', 'X'], what: 'Files: cut the selection' },
  { keys: ['Ctrl', 'C'], what: 'Files: copy the selection' },
  { keys: ['Ctrl', 'V'], what: 'Files: paste into this folder' },
  { keys: ['Delete'], what: 'Files: delete the selection' },
  { keys: ['Ctrl', 'S'], what: 'Editor: save' },
  { keys: ['/'], what: 'Console: type a command' },
  { keys: ['g', 'h'], what: 'Dashboard' },
  { keys: ['g', 'm'], what: 'Your account' },
  ...Object.entries(GO_KEYS).map(([k, v]) => ({ keys: ['g', k], what: `${v.label} (in a server)` })),
];

/** Resolves a `g <key>` chord to a path, or null. */
export function chordTarget(key: string, serverId: string | null): string | null {
  if (key === 'h') return '/';
  if (key === 'm') return '/me';
  const go = GO_KEYS[key];
  if (!go || !serverId) return null;
  return `/servers/${serverId}${go.section ? `/${go.section}` : ''}`;
}

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => prev?.focus?.();
  }, []);
  return createPortal(
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        className="pbox dlg"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === '?') {
            e.preventDefault();
            onClose();
          }
        }}
        style={{ maxWidth: 440, textAlign: 'left' }}
      >
        <h3>Keyboard shortcuts</h3>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable (axe scrollable-region-focusable) */}
        <div className="det" tabIndex={0} style={{ padding: 0, maxHeight: '60vh', overflow: 'auto' }}>
          {SHORTCUT_HELP.map((s) => (
            <Fragment key={s.keys.join('+') + s.what}>
              <span>
                {s.keys.map((k, i) => (
                  <Fragment key={k}>
                    {i ? (s.keys[0] === 'g' ? ' then ' : ' + ') : ''}
                    <Kbd>{k}</Kbd>
                  </Fragment>
                ))}
              </span>
              <span>{s.what}</span>
            </Fragment>
          ))}
        </div>
        <p className="mute" style={{ fontSize: 12.5 }}>
          Shortcuts are ignored while you type in a field.
        </p>
        <div className="dacts">
          <button type="button" className="pbtn wh" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

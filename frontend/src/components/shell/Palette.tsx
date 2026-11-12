import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useServers } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { useRedact } from '@/lib/redact';
import { useUi } from '@/stores/ui';
import { SERVER_SECTIONS } from './nav';

/**
 * Quick actions palette (stock lib/quickActions @550027d, Ctrl+Space; we also take Ctrl+K). Jump to a server,
 * a section of the current server, account pages, or flip a preference. Keyboard: ↑/↓, Enter, Esc.
 */
export type PaletteItem = {
  id: string;
  label: string;
  hint?: string;
  icon: IconName;
  group: string;
  run: () => void;
};

/** Case-insensitive match on every word; earlier/denser matches rank first. */
export function rank(items: PaletteItem[], q: string): PaletteItem[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const scored: { it: PaletteItem; score: number }[] = [];
  for (const it of items) {
    const hay = `${it.label} ${it.hint ?? ''} ${it.group}`.toLowerCase();
    let score = 0;
    let ok = true;
    for (const w of words) {
      const i = hay.indexOf(w);
      if (i < 0) {
        ok = false;
        break;
      }
      score += i === 0 ? 0 : hay[i - 1] === ' ' ? 1 : 3;
    }
    if (ok) scored.push({ it, score });
  }
  return scored.sort((a, b) => a.score - b.score).map((x) => x.it);
}

export function Palette({ serverId, onClose }: { serverId: string | null; onClose: () => void }) {
  const nav = useNavigate();
  const servers = useServers();
  const { toggleTheme, toggleSidebarHidden } = useUi();
  const redact = useRedact();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const items = useMemo(() => {
    const go = (to: string) => () => nav(to);
    const list: PaletteItem[] = [];
    const all = (servers.data?.data ?? []) as ApiServer[];
    const current = all.find((s) => s.uuid === serverId);
    if (current)
      for (const sec of SERVER_SECTIONS.filter((x) => !x.perm || can(current, x.perm)))
        list.push({
          id: `sec:${sec.id}`,
          label: sec.label,
          hint: current.name,
          icon: sec.icon,
          group: 'This server',
          run: go(`/servers/${current.uuid}${sec.id ? `/${sec.id}` : ''}`),
        });
    for (const s of all)
      list.push({
        id: `srv:${s.uuid}`,
        label: s.name,
        hint: s.egg?.name,
        icon: 'box',
        group: 'Servers',
        run: go(`/servers/${s.uuid}`),
      });
    list.push(
      { id: 'home', label: 'Dashboard', icon: 'home', group: 'Go to', run: go('/') },
      { id: 'activity', label: 'Account activity', icon: 'clock', group: 'Go to', run: go('/activity') },
      ...(
        [
          ['', 'Account profile'],
          ['security', 'Security and two-factor'],
          ['passkeys', 'Passkeys'],
          ['ssh', 'SSH keys'],
          ['api', 'API keys'],
          ['snippets', 'Command snippets'],
          ['sessions', 'Sessions'],
        ] as const
      ).map(([t, label]) => ({
        id: `me:${t}`,
        label,
        icon: 'gear' as const,
        group: 'Account',
        run: go(t ? `/me?tab=${t}` : '/me'),
      })),
      { id: 'theme', label: 'Switch light / dark theme', icon: 'sun', group: 'Actions', run: toggleTheme },
      {
        id: 'redact',
        label: redact.on ? 'Show IP addresses' : 'Hide IP addresses',
        icon: 'lock',
        group: 'Actions',
        run: () => redact.set(!redact.on),
      },
      {
        id: 'sidebar',
        label: 'Show or hide the sidebar',
        icon: 'panel',
        group: 'Actions',
        run: toggleSidebarHidden,
      },
    );
    return list;
  }, [servers.data, serverId, nav, toggleTheme, toggleSidebarHidden, redact]);

  const shown = useMemo(() => rank(items, q).slice(0, 50), [items, q]);
  const active = Math.min(sel, Math.max(0, shown.length - 1));

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => prev?.focus?.();
  }, []);
  useEffect(() => {
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, id]);

  const pick = (it: PaletteItem | undefined) => {
    if (!it) return;
    onClose();
    it.run();
  };

  return createPortal(
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pbox dlg palette" role="dialog" aria-modal="true" aria-label="Quick actions">
        <label className="spill" style={{ width: '100%' }}>
          <Icon name="search" size={14} />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={shown.length ? `${id}-${active}` : undefined}
            aria-label="Search servers, pages and actions"
            placeholder="Search servers, pages and actions…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((active + 1) % Math.max(1, shown.length));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((active - 1 + shown.length) % Math.max(1, shown.length));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(shown[active]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
          />
        </label>
        <div id={`${id}-list`} role="listbox" aria-label="Results" className="pal-list">
          {shown.length ? (
            shown.map((it, i) => (
              <div
                key={it.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                className={i === active ? 'pal-it on' : 'pal-it'}
                onMouseMove={() => i !== active && setSel(i)}
                onClick={() => pick(it)}
                onKeyDown={(e) => e.key === 'Enter' && pick(it)}
              >
                <Icon name={it.icon} size={14} />
                <span className="grow">
                  {it.label}
                  {it.hint ? <small className="mute"> · {it.hint}</small> : null}
                </span>
                <small className="mute">{it.group}</small>
              </div>
            ))
          ) : (
            <p className="mute" style={{ padding: '8px 12px' }}>
              Nothing matches “{q}”.
            </p>
          )}
        </div>
        <small className="mute">↑ ↓ to move · Enter to open · Esc to close</small>
      </div>
    </div>,
    document.body,
  );
}

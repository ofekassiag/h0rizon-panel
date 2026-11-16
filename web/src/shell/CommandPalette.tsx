// Ctrl K (design system CommandPalette, M1 scope): servers and pages, keyboard first. Players, files, marketplace
// and console mode (`>`) join as those sections ship.
import type { ApiServer } from '@h0/core/api/types';
import { hue } from '@h0/core/hue';
import { Icon, type IconName } from '@h0/ds';
import { useNavigate } from '@tanstack/react-router';
import { Dialog as D } from 'radix-ui';
import { useEffect, useMemo, useState } from 'react';
import { CLASSIC } from '@/app/handoff';

/** Extra rows a place adds (the admin area: servers, users, nodes, eggs, pages; AdminSearch). */
export interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: IconName;
  /** `.tt2` type tag on the right ("Server", "User", "Page") */
  tag: string;
  /** an app route, or `href` for a page outside the app (the classic admin) */
  to?: string;
  href?: string;
}

interface Item {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon?: IconName;
  tag?: string;
  tile?: { text: string; hue: number };
  run: () => void;
}

/** All words must appear (v1 rank rule). */
export function matches(label: string, q: string) {
  const l = label.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => l.includes(w));
}

export function usePaletteHotkey(open: () => void, help: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.(
        'input, textarea, [contenteditable=true], [role=dialog]',
      );
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      } else if (e.key === '?' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        help();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, help]);
}

export function CommandPalette({
  open,
  onOpenChange,
  servers,
  extra,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  servers: ApiServer[];
  /** replaces the default rows (the admin area brings its own groups) */
  extra?: PaletteEntry[];
}) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const items = useMemo<Item[]>(() => {
    const close = () => onOpenChange(false);
    const go = (href: string) => () => {
      close();
      location.assign(href);
    };
    const all: Item[] = extra
      ? extra.map((e) => ({
          ...e,
          run: () => {
            close();
            if (e.href) location.assign(e.href);
            else void nav({ to: e.to as never });
          },
        }))
      : [
          ...servers.map<Item>((s) => ({
            id: s.uuid,
            group: 'Servers',
            label: s.name,
            sub: s.node_name,
            tile: {
              text: s.name
                .replace(/[^A-Za-z0-9]/g, '')
                .slice(0, 2)
                .toUpperCase(),
              hue: hue(s.name),
            },
            run: () => {
              close();
              void nav({ to: '/servers/$id', params: { id: s.uuid_short } });
            },
          })),
          {
            id: 'home',
            group: 'Pages',
            label: 'Home',
            icon: 'home',
            run: () => {
              close();
              void nav({ to: '/' });
            },
          },
          {
            id: 'account',
            group: 'Pages',
            label: 'Account settings',
            icon: 'gear',
            run: () => {
              close();
              void nav({ to: '/me' });
            },
          },
          {
            id: 'activity',
            group: 'Pages',
            label: 'Account activity',
            icon: 'clock',
            run: () => {
              close();
              void nav({ to: '/activity' });
            },
          },
          { id: 'classic', group: 'Pages', label: 'Classic panel', icon: 'out', run: go(CLASSIC) },
        ];
    const hits = q.trim() ? all.filter((i) => matches(`${i.label} ${i.sub ?? ''} ${i.tag ?? ''}`, q)) : all;
    // long admin lists: a few per group until the query narrows them
    if (!extra) return hits;
    const per = new Map<string, number>();
    return hits.filter((i) => {
      const n = (per.get(i.group) ?? 0) + 1;
      per.set(i.group, n);
      return n <= (q.trim() ? 8 : 4);
    });
  }, [servers, extra, q, nav, onOpenChange]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the highlight whenever the query changes
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    if (!open) setQ('');
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[sel]?.run();
    }
  };
  let last = '';
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="scrim h0-scrim" />
        <div className="h0-dlgwrap h0-cpwrap">
          <D.Content className="cp2 h0-cp" aria-describedby={undefined} onKeyDown={onKey}>
            <D.Title className="h0-sr">Search</D.Title>
            <div className="cp2-in">
              <Icon name="search" size={18} />
              <input
                aria-label={extra ? 'Search everything' : 'Search servers and pages'}
                role="combobox"
                aria-expanded="true"
                aria-controls="h0-cp-list"
                aria-activedescendant={items[sel] ? `h0-cp-${items[sel].id}` : undefined}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={
                  extra ? 'Search everything: servers, users, nodes, settings…' : 'Search servers and pages…'
                }
              />
              <kbd>Esc</kbd>
            </div>
            <div className={extra ? 'cp2-b h0-cp1' : 'cp2-b'}>
              <div className="cp2-l" role="listbox" id="h0-cp-list" aria-label="Results">
                {items.length === 0 ? <div className="ml">No results for “{q}”</div> : null}
                {items.map((it, i) => {
                  const head =
                    it.group !== last ? (
                      <div className="ml" role="presentation">
                        {it.group}
                      </div>
                    ) : null;
                  last = it.group;
                  return (
                    <div key={it.id} role="presentation">
                      {head}
                      <button
                        type="button"
                        id={`h0-cp-${it.id}`}
                        className="cp2-r"
                        role="option"
                        aria-selected={i === sel}
                        tabIndex={-1}
                        onMouseMove={() => setSel(i)}
                        onClick={it.run}
                      >
                        <span className="ti">
                          {it.tile ? (
                            <span
                              className="h0-cptile"
                              style={{ background: `hsl(${it.tile.hue} 50% 50% / .22)` }}
                            >
                              {it.tile.text}
                            </span>
                          ) : it.icon ? (
                            <Icon name={it.icon} size={16} />
                          ) : null}
                        </span>
                        <span className="tx">
                          {it.label}
                          {it.sub ? <small>{it.sub}</small> : null}
                        </span>
                        {it.tag ? <span className="tt2">{it.tag}</span> : null}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="cp2-ft">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> Move
              </span>
              <span>
                <kbd>Enter</kbd> Open
              </span>
              <span>
                <kbd>Esc</kbd> Close
              </span>
            </div>
          </D.Content>
        </div>
      </D.Portal>
    </D.Root>
  );
}

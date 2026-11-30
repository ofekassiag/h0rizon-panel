// Creative "Runs on" server-software stack + floating compatibility deck (D-046 polish).
// Replaces the plain browser `title` tooltip on the stacked loader icons in Browse, Compare, and cards:
// hovering or focusing fans the icons open and portals an interactive deck grouped by ecosystem
// (Plugins, Mods, Proxy, Vanilla), highlighting the active server's jar, previewing each loader's
// 1-line description on hover, and letting users click any loader in Browse to filter by it.

import { softwareLogo } from '@h0/core/logos';
import type { CategoryId, Listing } from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { Icon } from '@h0/ds';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadersOf } from './Fused';
import './jarstack.css';

export type JarGroup = 'Plugins' | 'Mods' | 'Proxy' | 'Vanilla';

export interface JarMeta {
  id: string;
  name: string;
  group: JarGroup;
  line: string;
  eol?: boolean;
}

export const JAR_META: Record<string, JarMeta> = {
  paper: { id: 'paper', name: 'Paper', group: 'Plugins', line: 'Fast, runs Bukkit and Spigot plugins' },
  purpur: { id: 'purpur', name: 'Purpur', group: 'Plugins', line: 'Paper plus extra gameplay settings' },
  folia: { id: 'folia', name: 'Folia', group: 'Plugins', line: 'Splits the world across CPU cores' },
  spigot: { id: 'spigot', name: 'Spigot', group: 'Plugins', line: 'The original, slower than Paper' },
  bukkit: {
    id: 'bukkit',
    name: 'Bukkit',
    group: 'Plugins',
    line: 'Classic plugin API supported by Paper & Spigot',
  },
  fabric: { id: 'fabric', name: 'Fabric', group: 'Mods', line: 'Light and fast, updates first' },
  neoforge: { id: 'neoforge', name: 'NeoForge', group: 'Mods', line: 'Big modpacks on 1.20.2+' },
  forge: { id: 'forge', name: 'Forge', group: 'Mods', line: 'Classic mod loader for older modpacks' },
  quilt: { id: 'quilt', name: 'Quilt', group: 'Mods', line: 'Fabric-compatible community fork' },
  velocity: { id: 'velocity', name: 'Velocity', group: 'Proxy', line: 'Fast and secure. Paper’s own proxy.' },
  bungeecord: { id: 'bungeecord', name: 'BungeeCord', group: 'Proxy', line: 'The classic Minecraft proxy' },
  waterfall: {
    id: 'waterfall',
    name: 'Waterfall',
    group: 'Proxy',
    line: 'No longer updated. Velocity is its successor.',
    eol: true,
  },
  vanilla: {
    id: 'vanilla',
    name: 'Vanilla',
    group: 'Vanilla',
    line: 'Mojang’s own server jar. Datapacks still work.',
  },
};

export const JAR_GROUPS: JarGroup[] = ['Plugins', 'Mods', 'Proxy', 'Vanilla'];

export function jarMetaOf(id: string): JarMeta {
  const key = id.toLowerCase();
  return (
    JAR_META[key] ?? {
      id: key,
      name: softwareName(key),
      group: 'Plugins',
      line: `Runs on ${softwareName(key)} servers`,
    }
  );
}

/** Marketplace Browse category that owns a server software / loader id. */
export function jarCategoryOf(id: string): CategoryId {
  const group = jarMetaOf(id).group;
  if (group === 'Mods') return 'mod';
  if (group === 'Vanilla') return 'datapack';
  return 'plugin';
}

const CAT_PLURAL: Partial<Record<CategoryId, string>> = {
  plugin: 'Plugins',
  mod: 'Mods',
  datapack: 'Datapacks',
};

interface PopPos {
  top: number;
  left: number;
  above: boolean;
}

/** Stacked loader icons with a tactile fan-out and portaled floating compatibility deck on hover/focus. */
export function JarStack({
  l,
  first,
  n = 4,
  activeLoaders,
  currentCategory,
  onPickLoader,
  emptyLabel = 'Any server',
}: {
  l: Listing;
  first?: string | null;
  n?: number;
  activeLoaders?: string[];
  currentCategory?: CategoryId;
  onPickLoader?: (id: string) => void;
  emptyLabel?: string;
}) {
  const ids = loadersOf(l).filter((x) => softwareLogo(x));
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<string | null>(null);
  const [pos, setPos] = useState<PopPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const openedByFocusRef = useRef(false);
  const popId = useId();

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleOpen = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => setOpen(true), 90);
  }, [clearTimer]);

  const scheduleClose = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setOpen(false);
      setSpot(null);
    }, 150);
  }, [clearTimer]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const popW = Math.min(336, window.innerWidth - 24);
    const estH = popRef.current?.offsetHeight ?? 210;
    const spaceBelow = window.innerHeight - r.bottom;
    const above = spaceBelow < estH + 16 && r.top > estH + 16;
    const top = above
      ? Math.max(12, r.top - estH - 10)
      : Math.min(window.innerHeight - estH - 12, r.bottom + 10);
    const idealLeft = r.left + r.width / 2 - popW / 2;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, idealLeft));
    setPos({ top, left, above });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = window.requestAnimationFrame(place);
    return () => window.cancelAnimationFrame(raf);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSpot(null);
      }
    };
    const onScroll = () => setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  if (!ids.length) return <span className="mf-pxchip">{emptyLabel}</span>;

  const targetKey = first?.toLowerCase() ?? null;
  const ord = targetKey && ids.includes(targetKey) ? [targetKey, ...ids.filter((x) => x !== targetKey)] : ids;
  const targetMatches = !!targetKey && ids.includes(targetKey);
  const grouped = JAR_GROUPS.map((group) => ({
    group,
    items: ord.map(jarMetaOf).filter((m) => m.group === group),
  })).filter((g) => g.items.length > 0);
  const spotMeta = spot ? jarMetaOf(spot) : null;
  const spotCat = spotMeta ? jarCategoryOf(spotMeta.id) : null;
  const spotSwitches =
    !!onPickLoader &&
    !!currentCategory &&
    !!spotCat &&
    spotCat !== currentCategory &&
    !(currentCategory === 'modpack' && spotCat === 'mod');
  const extra = ord.length - n;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`mf-jstack${open ? ' open' : ''}`}
        aria-expanded={open}
        aria-describedby={open ? popId : undefined}
        aria-label={`Runs on ${ord.map(softwareName).join(', ')}`}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={() => {
          clearTimer();
          if (!open) {
            openedByFocusRef.current = true;
            setOpen(true);
          }
        }}
        onBlur={(e) => {
          if (e.relatedTarget && popRef.current?.contains(e.relatedTarget as Node)) return;
          scheduleClose();
        }}
        onClick={(e) => {
          e.stopPropagation();
          clearTimer();
          if (openedByFocusRef.current) {
            openedByFocusRef.current = false;
            setOpen(true);
            return;
          }
          setOpen((v) => !v);
        }}
      >
        <span className="mf-js-icons" aria-hidden="true">
          {ord.slice(0, n).map((id, idx) => (
            <span
              key={id}
              className={`mf-js-ico${id === targetKey ? ' yours' : ''}`}
              style={{ ['--i' as string]: idx }}
            >
              <img src={softwareLogo(id) ?? ''} alt="" width={20} height={20} loading="lazy" />
            </span>
          ))}
        </span>
        {extra > 0 ? <small className="mf-js-more">+{extra}</small> : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popRef}
              id={popId}
              role="tooltip"
              className={`mkf mf-jpop${pos?.above ? ' above' : ''}`}
              style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
              onMouseEnter={clearTimer}
              onMouseLeave={scheduleClose}
            >
              <div className="mf-jpop-h">
                <div className="mf-jpop-t">
                  <span className="eyebrow">Runs on</span>
                  <span className="cnt">
                    {ord.length} {ord.length === 1 ? 'loader' : 'loaders'}
                  </span>
                </div>
                {targetKey ? (
                  <span className={`mf-jpop-fit ${targetMatches ? 'ok' : 'no'}`}>
                    <Icon name={targetMatches ? 'check' : 'x'} size={12} />
                    {targetMatches ? `Fits ${softwareName(targetKey)}` : `Not on ${softwareName(targetKey)}`}
                  </span>
                ) : null}
              </div>

              <div className="mf-jpop-body">
                {grouped.map(({ group, items }) => (
                  <div key={group} className="mf-jpop-grp">
                    <span className="mf-jpop-gl">{group}</span>
                    <div className="mf-jpop-chips">
                      {items.map((m) => {
                        const logo = softwareLogo(m.id);
                        const yours = m.id === targetKey;
                        const active = !!activeLoaders?.includes(m.id);
                        const inner = (
                          <>
                            {logo ? <img src={logo} alt="" width={18} height={18} /> : null}
                            <span className="nm">{m.name}</span>
                            {yours ? <span className="tag">Yours</span> : null}
                            {m.eol ? <span className="eol">EOL</span> : null}
                          </>
                        );
                        const cls = `mf-jchip${yours ? ' yours' : ''}${active ? ' active' : ''}${m.eol ? ' is-eol' : ''}`;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={cls}
                            onMouseEnter={() => setSpot(m.id)}
                            onFocus={() => setSpot(m.id)}
                            onMouseLeave={() => setSpot(null)}
                            onClick={
                              onPickLoader
                                ? () => {
                                    onPickLoader(m.id);
                                    setOpen(false);
                                  }
                                : () => setSpot(m.id)
                            }
                          >
                            {inner}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className={`mf-jpop-ft${spotMeta ? ' lit' : ''}`}>
                {spotMeta ? (
                  <>
                    {softwareLogo(spotMeta.id) ? (
                      <img src={softwareLogo(spotMeta.id) ?? ''} alt="" width={14} height={14} />
                    ) : null}
                    <b>{spotMeta.name}</b>
                    <span>{spotMeta.line}</span>
                    {spotSwitches && spotCat ? (
                      <span className="mf-jpop-go">
                        {CAT_PLURAL[spotCat] ?? spotCat}
                        <Icon name="arrr" size={12} />
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span>
                    {onPickLoader
                      ? 'Hover a loader for details · click to filter'
                      : 'Hover any loader to inspect compatibility'}
                  </span>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

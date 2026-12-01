// The server / instance picker used in the market bar ("For …") and on item pages ("Install on").
import { softwareLogo } from '@h0/core/logos';
import { softwareName } from '@h0/core/marketCompat';
import { getTargets } from '@h0/core/marketEngine';
import { Icon } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { useMarketTarget } from './target';

/** Prototype `.forpill` + `.pop` server picker: jar logo, server/instance name, right-aligned loader & MC version. */
export function ForPicker({
  t,
  onPublish,
  variant = 'nav',
  id,
}: {
  t: ReturnType<typeof useMarketTarget>;
  /** Shows the "Publish preset" row when given (nav bar only). */
  onPublish?: () => void;
  /** `nav`: the "For …" pill in the market bar. `field`: the full-width "Install on" field on an item page. */
  variant?: 'nav' | 'field';
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const target = t.target;
  const logo = target?.software ? softwareLogo(target.software) : null;

  // Load targets for every listed server while the menu is open so each row displays its jar logo + version
  const allTargets = useQueries({
    queries: t.servers.slice(0, 16).map((s) => ({
      queryKey: ['market', 'targets', s.uuid_short],
      queryFn: async () => (await getTargets(s.uuid_short)) ?? [],
      enabled: open,
      staleTime: 60_000,
      retry: false,
    })),
  });

  const place = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pw = variant === 'field' ? r.width : popRef.current?.offsetWidth || 280;
    const ph = popRef.current?.offsetHeight || 200;
    const left = Math.max(8, Math.min(r.right - pw, window.innerWidth - pw - 8));
    let top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    setPos({ top, left });
    setWidth(variant === 'field' ? r.width : undefined);
  }, [variant]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = window.requestAnimationFrame(place);
    return () => window.cancelAnimationFrame(raf);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (btnRef.current?.contains(node) || popRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  interface ForOption {
    key: string;
    server: string;
    instance: string | null;
    label: string;
    software?: string | null;
    version?: string | null;
    active: boolean;
  }

  const options: ForOption[] = [];
  t.servers.slice(0, 16).forEach((s, i) => {
    const list = s.uuid_short === t.server?.uuid_short ? t.targets : (allTargets[i]?.data ?? []);
    if (list.length > 0) {
      for (const x of list) {
        const isCurrent =
          s.uuid_short === target?.server && (x.instance ?? null) === (target?.instance ?? null);
        options.push({
          key: `${s.uuid_short}:${x.instance ?? ''}`,
          server: s.uuid_short,
          instance: x.instance ?? null,
          label: x.instance ? `${s.name} › ${x.name}` : s.name,
          software: x.software,
          version: x.version,
          active: isCurrent,
        });
      }
    } else {
      options.push({
        key: `${s.uuid_short}:`,
        server: s.uuid_short,
        instance: null,
        label: s.name,
        software: null,
        version: null,
        active: s.uuid_short === target?.server && !target?.instance,
      });
    }
  });

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        id={id}
        className={variant === 'field' ? 'mf-for field' : 'mf-for'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {logo ? <img src={logo} alt="" width={18} height={18} /> : <Icon name="box" size={16} />}
        {variant === 'nav' ? (
          <>
            <span className="mf-dim">For</span>{' '}
          </>
        ) : null}
        <bdi>
          {target
            ? target.instance
              ? `${target.serverName} › ${target.name}`
              : target.serverName
            : t.loading
              ? 'Loading…'
              : t.servers.length
                ? 'Pick a server to see what works'
                : 'No server'}
        </bdi>
        {target?.software ? (
          <span className="mc">
            {softwareName(target.software)} {target.version ?? ''}
          </span>
        ) : null}
        <span className="h0-sr">, change where to install</span>
        <Icon name="chev" size={14} />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popRef}
              className="mkf mf-forpop"
              role="menu"
              aria-label={variant === 'field' ? 'Install on' : 'Check everything against'}
              style={
                pos
                  ? { top: pos.top, left: pos.left, ...(width ? { width, maxWidth: width } : {}) }
                  : { top: -9999, left: -9999 }
              }
            >
              <div className="mf-forpop-lab">
                {variant === 'field' ? 'Install on' : 'Check everything against'}
              </div>
              {options.length ? (
                options.map((opt) => {
                  const jLogo = opt.software ? softwareLogo(opt.software) : null;
                  const meta = opt.software
                    ? `${softwareName(opt.software)}${opt.version ? ` ${opt.version}` : ''}`
                    : '';
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={opt.active}
                      className={`mf-forpop-mi${opt.active ? ' act' : ''}`}
                      onClick={() => {
                        t.set({ server: opt.server, instance: opt.instance });
                        setOpen(false);
                      }}
                    >
                      <span className="ico" aria-hidden="true">
                        {jLogo ? (
                          <img src={jLogo} alt="" width={20} height={20} />
                        ) : (
                          <Icon name="box" size={16} />
                        )}
                      </span>
                      <span className="nm">{opt.label}</span>
                      {meta ? <small className="mc">{meta}</small> : null}
                      {opt.active ? (
                        <span className="chk" aria-hidden="true">
                          <Icon name="check" size={13} />
                        </span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <div className="mf-forpop-empty">No servers you can install on</div>
              )}
              {onPublish ? (
                <>
                  <div className="mf-forpop-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="mf-forpop-mi"
                    disabled={!target}
                    onClick={() => {
                      setOpen(false);
                      onPublish();
                    }}
                  >
                    <span className="ico" aria-hidden="true">
                      <Icon name="upload" size={16} />
                    </span>
                    <span className="nm">Publish preset</span>
                  </button>
                </>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

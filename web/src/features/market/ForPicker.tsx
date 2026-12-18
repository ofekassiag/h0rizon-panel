// The server / instance picker used in the market bar ("For …") and on item pages ("Install on").
import { softwareLogo } from '@h0/core/logos';
import { softwareName } from '@h0/core/marketCompat';
import { getTargets } from '@h0/core/marketEngine';
import { Icon } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { MarketImage } from './Fused';
import { useMarketCopy } from './i18n';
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
  const copy = useMarketCopy();
  const menuId = useId();
  const initialFocus = useRef<'selected' | 'first' | 'last'>('selected');
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const target = t.target;
  const logo = target?.software ? softwareLogo(target.software) : null;
  const unavailable = !t.loading && (Boolean(t.error) || (!target && t.servers.length > 0));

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

  const menuItems = useCallback(
    () =>
      Array.from(
        popRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [],
      ),
    [],
  );
  const close = useCallback(() => {
    setOpen(false);
    btnRef.current?.focus();
  }, []);
  const show = (focus: typeof initialFocus.current = 'selected') => {
    initialFocus.current = focus;
    setOpen(true);
  };
  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = menuItems();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    switch (event.key) {
      case 'ArrowDown':
        next = items[(current + 1) % items.length];
        break;
      case 'ArrowUp':
        next = items[(current < 0 ? items.length - 1 : current - 1 + items.length) % items.length];
        break;
      case 'Home':
        next = items[0];
        break;
      case 'End':
        next = items.at(-1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      case 'Tab':
        close();
        return;
      default:
        return;
    }
    event.preventDefault();
    next?.focus();
  };

  const place = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pw =
      variant === 'field' ? Math.min(r.width, window.innerWidth - 16) : popRef.current?.offsetWidth || 280;
    const ph = popRef.current?.offsetHeight || 200;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const left = Math.max(8, Math.min(rtl ? r.left : r.right - pw, window.innerWidth - pw - 8));
    let top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    setPos({ top, left });
    setWidth(variant === 'field' ? pw : undefined);
  }, [variant]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = window.requestAnimationFrame(place);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (popRef.current) observer?.observe(popRef.current);
    return () => {
      window.cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node;
      if (btnRef.current?.contains(node) || popRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onFocus = (e: FocusEvent) => {
      const node = e.target as Node;
      if (btnRef.current?.contains(node) || popRef.current?.contains(node)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('focusin', onFocus);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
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

  // The target rows may be replaced as additional instances finish loading. Keep focus inside the menu.
  useLayoutEffect(() => {
    if (
      !open ||
      !pos ||
      !popRef.current ||
      (popRef.current !== document.activeElement && popRef.current.contains(document.activeElement))
    )
      return;
    const items = menuItems();
    const preferred =
      initialFocus.current === 'first'
        ? items[0]
        : initialFocus.current === 'last'
          ? items.at(-1)
          : items.find((item) => item.getAttribute('aria-checked') === 'true');
    (preferred ?? items[0] ?? popRef.current).focus();
  });

  const label = target
    ? target.instance
      ? `${target.serverName} › ${target.name}`
      : target.serverName
    : t.loading
      ? copy('Loading…', 'טוען…')
      : unavailable
        ? copy('Target unavailable', 'יעד לא זמין')
        : t.servers.length
          ? copy('Pick a server to see what works', 'בחירת שרת לבדיקת תאימות')
          : copy('No server', 'אין שרת');
  const menuLabel =
    variant === 'field'
      ? copy('Install on', 'התקנה על')
      : copy('Check everything against', 'בדיקת תאימות עבור');

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        id={id}
        className={variant === 'field' ? 'mf-for field' : 'mf-for'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (open) menuItems()[event.key === 'ArrowDown' ? 0 : menuItems().length - 1]?.focus();
            else show(event.key === 'ArrowDown' ? 'first' : 'last');
          }
        }}
      >
        <MarketImage
          src={logo ?? undefined}
          alt=""
          width={18}
          height={18}
          fallback={<Icon name="box" size={16} />}
        />
        {variant === 'nav' ? (
          <>
            <span className="mf-dim">{copy('For', 'עבור')}</span>{' '}
          </>
        ) : null}
        <bdi title={label}>{label}</bdi>
        {target?.software ? (
          <span className="mc">
            {softwareName(target.software)} {target.version ?? ''}
          </span>
        ) : null}
        <span className="h0-sr">, {copy('change where to install', 'שינוי יעד ההתקנה')}</span>
        <Icon name="chev" size={14} />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popRef}
              className="mkf mf-forpop"
              id={menuId}
              role="menu"
              tabIndex={-1}
              aria-label={menuLabel}
              onKeyDown={onMenuKey}
              style={
                pos
                  ? { top: pos.top, left: pos.left, ...(width ? { width, maxWidth: width } : {}) }
                  : { top: -9999, left: -9999 }
              }
            >
              <div className="mf-forpop-lab">{menuLabel}</div>
              {unavailable ? (
                <div className="mf-forpop-empty mf-forpop-warning">
                  {copy(
                    'Installation target unavailable. Try again or choose another server.',
                    'יעד ההתקנה לא זמין. נסו שוב או בחרו שרת אחר.',
                  )}
                </div>
              ) : null}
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
                      tabIndex={-1}
                      aria-checked={opt.active}
                      className={`mf-forpop-mi${opt.active ? ' act' : ''}`}
                      onClick={() => {
                        t.set({ server: opt.server, instance: opt.instance });
                        close();
                      }}
                    >
                      <span className="ico" aria-hidden="true">
                        <MarketImage
                          src={jLogo ?? undefined}
                          alt=""
                          width={20}
                          height={20}
                          fallback={<Icon name="box" size={16} />}
                        />
                      </span>
                      <bdi className="nm" title={opt.label}>
                        {opt.label}
                      </bdi>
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
                <div className="mf-forpop-empty">
                  {copy('No servers you can install on', 'אין שרתים זמינים להתקנה')}
                </div>
              )}
              {unavailable ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="mf-forpop-mi"
                  onClick={() => {
                    t.retry();
                    close();
                  }}
                >
                  <Icon name="refresh" size={16} />
                  <span className="nm">{copy('Retry', 'ניסיון חוזר')}</span>
                </button>
              ) : null}
              {onPublish ? (
                <>
                  <div className="mf-forpop-sep" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    className="mf-forpop-mi"
                    disabled={!target}
                    onClick={() => {
                      close();
                      onPublish();
                    }}
                  >
                    <span className="ico" aria-hidden="true">
                      <Icon name="upload" size={16} />
                    </span>
                    <span className="nm">{copy('Publish preset', 'פרסום תבנית שרת')}</span>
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

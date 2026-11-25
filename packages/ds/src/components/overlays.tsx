// Overlays on Radix primitives with the artifact's classes: RichDialog (every pick-and-do flow, the `.h0d` shell),
// ConfirmDialog (RichDialog .rdlg-sm), Menu (.pop/.r), Select (.strig + .pop.slist).
import { ContextMenu as C, Dialog as D, DropdownMenu as M, Popover as Po, Select as S } from 'radix-ui';
import {
  type Context,
  createContext,
  type JSX,
  type ReactNode,
  type SyntheticEvent,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '../cn';
import { Button, Icon, type IconName, Kbd } from './basics';

/**
 * React bubbles events from a portal up the component tree, not the DOM. A menu or dialog used inside a clickable
 * row (a list row that opens on click) would otherwise hand every click on its items to that row too, which
 * navigates away and unmounts the dialog the item just opened. Every overlay surface stops clicks here.
 */
const keepClick = (e: SyntheticEvent) => e.stopPropagation();

/** The focused element, if it is a real one (not <body>), or null (no DOM, e.g. server render). */
const activeEl = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body ? a : null;
};

export interface RichDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Accepted for source compatibility and ignored: the shell draws no icon disc or tile (owner, 2026-11-24). */
  icon?: IconName;
  /** Accepted and ignored, like `icon`. */
  iconTone?: 'neutral' | 'bad' | 'warn' | 'acc';
  /** A muted row under the title and description (facts about the thing the dialog acts on). */
  meta?: ReactNode;
  /** Context strip under the header (a path, server or node). */
  context?: ReactNode;
  /** Optional segmented tab bar (ways of doing the same job, never navigation). */
  tabs?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Footer start: a hint, link, step count or key hints. */
  footerStart?: ReactNode;
  /** Footer actions, right side: outline Cancel/Back and exactly one primary. */
  footer?: ReactNode;
  children?: ReactNode;
  /**
   * The 36px tile beside the title (the server's own icon, an item's art). Left out, the page's `DialogTileProvider`
   * supplies it; `false` draws none even inside a provider (a dialog about several servers).
   */
  tile?: ReactNode | false;
  /** A locked dialog (SetupProgress): this chip sits where the X would be, and Esc / outside clicks don't close it. */
  locked?: ReactNode;
  /** Extra class on the body (e.g. `sp2` for SetupProgress). */
  bodyClass?: string;
  /** Extra class on the dialog box itself (e.g. `hsd` for HealthScoreDialog). */
  className?: string;
  /**
   * false: no focus trap and no pointer block outside, for third-party popups that open on <body> (reCAPTCHA and
   * hCaptcha puzzles). The scrim stays; outside clicks don't close it (Esc, X and Cancel do). Default true.
   */
  modal?: boolean;
}

/** The header tile for dialogs opened inside a page about one thing (a server page provides its server's icon). */
export const DialogTile: Context<ReactNode> = createContext<ReactNode>(null);

/** Dialogs rendered inside show `tile` beside their title unless they pass their own `tile` (or `false`). */
export function DialogTileProvider(p: { tile: ReactNode; children: ReactNode }): JSX.Element {
  return <DialogTile.Provider value={p.tile}>{p.children}</DialogTile.Provider>;
}

/**
 * The standard dialog (`.h0d`, packages/ds/src/styles/dialog.css): title, description and meta in the header, an
 * optional tile, no icon disc, no footer band. Header and footer stay put; the body scrolls. On phones it is a
 * bottom sheet (CSS).
 */
export function RichDialog(live: RichDialogProps) {
  // While it plays its exit (dialog.css "Motion") the dialog keeps showing what it showed when it closed: callers
  // often reset a wizard's step or clear the item a confirm is about (`open={!!target}`) in the same update. The
  // snapshot is taken after commit (layout effect), so the closing render reads the last committed open props.
  const shown = useRef(live);
  useLayoutEffect(() => {
    if (live.open) shown.current = live;
  });
  const p: RichDialogProps = live.open
    ? live
    : { ...shown.current, open: false, onOpenChange: live.onOpenChange };
  // Each opening (closed → open) mounts a fresh Content (`key`), so reopening during the exit runs the open focus
  // (FocusScope, Cancel's autoFocus) again. `opener` is what had focus when it opened: focus goes back there on close
  // (RichDialog has no D.Trigger, so Radix alone would leave focus on <body>). Derived state, set during render.
  const [run, setRun] = useState<{ open: boolean; n: number; opener: HTMLElement | null }>(() => ({
    open: live.open,
    n: 0,
    opener: live.open ? activeEl() : null,
  }));
  if (run.open !== live.open)
    setRun({
      open: live.open,
      n: live.open ? run.n + 1 : run.n,
      opener: live.open ? (activeEl() ?? run.opener) : run.opener,
    });
  const openNow = useRef(live.open);
  useLayoutEffect(() => {
    openNow.current = live.open;
  }, [live.open]);
  const returnFocus = (e: Event) => {
    e.preventDefault();
    // a close that ends after the dialog reopened must not pull focus out of the new one
    if (openNow.current) return;
    if (run.opener?.isConnected) run.opener.focus();
  };
  const size = p.size ?? 'md';
  const pageTile = useContext(DialogTile);
  const tile = p.tile === false ? null : (p.tile ?? pageTile);
  const modal = p.modal ?? true;
  const prevent = (e: Event) => e.preventDefault();
  const block = p.locked ? prevent : undefined;
  const state = p.open ? 'open' : 'closed';
  return (
    <D.Root open={p.open} onOpenChange={p.onOpenChange} modal={modal}>
      <D.Portal>
        {/* Radix draws no Overlay when not modal: the same scrim as a plain element. The plain elements carry
            `data-state` like Radix's own, so their closing animation (dialog.css "Motion") keeps them, and the Content
            inside the wrapper, mounted until the exit has played (Radix Presence, set up by D.Portal per child). */}
        {modal ? (
          <D.Overlay className="scrim h0-scrim h0d-scrim" onClick={keepClick} />
        ) : (
          <div
            className="scrim h0-scrim h0d-scrim"
            data-state={state}
            inert={!p.open}
            aria-hidden="true"
            onClick={keepClick}
          />
        )}
        {/* A closing dialog is inert: Radix stops trapping focus at close, and the focused primary would otherwise
            take a second Enter during the exit and run the old onConfirm again. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: only stops bubbling (keepClick) */}
        <div className="h0-dlgwrap" data-state={state} inert={!p.open} onClick={keepClick}>
          <D.Content
            key={run.n}
            onCloseAutoFocus={returnFocus}
            className={cn(
              'pbox rdlg h0d',
              size === 'sm' && 'rdlg-sm',
              size === 'lg' && 'rdlg-lg',
              size === 'xl' && 'rdlg-xl',
              p.className,
            )}
            {...(p.description ? {} : { 'aria-describedby': undefined })}
            onEscapeKeyDown={block}
            onPointerDownOutside={modal ? block : prevent}
            onInteractOutside={modal ? block : prevent}
          >
            <div className="h0d-hd">
              {tile != null && tile !== false ? <span className="h0d-tile">{tile}</span> : null}
              <div className="h0d-ti">
                <D.Title asChild>
                  <h2 className="h0d-title">{p.title}</h2>
                </D.Title>
                {p.description ? (
                  <D.Description asChild>
                    <p className="h0d-desc">{p.description}</p>
                  </D.Description>
                ) : null}
                {p.meta ? <div className="h0d-meta">{p.meta}</div> : null}
              </div>
              {p.locked ? (
                <span className="chip h0d-lock">
                  <Icon name="lock" size={13} />
                  {p.locked}
                </span>
              ) : (
                <D.Close className="h0d-x" aria-label="Close">
                  <Icon name="x" size={16} />
                </D.Close>
              )}
            </div>
            {p.context ? <div className="rdlg-ctx h0d-ctx">{p.context}</div> : null}
            {p.tabs}
            <div className={cn('rdlg-body', p.bodyClass)}>{p.children}</div>
            {p.footer || p.footerStart ? (
              <div className="rdlg-ft h0d-ft">
                {p.footerStart ? <span className="rdlg-ft-start">{p.footerStart}</span> : null}
                {p.footer}
              </div>
            ) : null}
          </D.Content>
        </div>
      </D.Portal>
    </D.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Accepted for source compatibility and ignored (the shell draws no icon). */
  icon?: IconName;
  tone?: 'neutral' | 'bad' | 'warn';
  meta?: ReactNode;
  children?: ReactNode;
  /** The primary repeats the verb of the title ("Delete server"), never "OK". */
  confirmLabel: string;
  /** When set, the user must type this to enable the primary (permanent deletes). */
  typeToConfirm?: string;
  busy?: boolean;
  onConfirm: () => void;
  /** Passed to RichDialog: a tile beside the title, or `false` for none (overrides the page's DialogTileProvider). */
  tile?: ReactNode | false;
}

/**
 * Confirm dialog. Every tone uses the normal primary (no red, owner 2026-11-24); destructive confirms (`bad`,
 * `warn`) start focus on Cancel.
 */
export function ConfirmDialog(p: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  // a caller may close the dialog itself (open={false}), which never reaches onOpenChange: start every open empty
  const [wasOpen, setWasOpen] = useState(p.open);
  if (p.open !== wasOpen) {
    setWasOpen(p.open);
    if (p.open) setTyped('');
  }
  const danger = p.tone === 'bad' || p.tone === 'warn';
  const blocked = p.typeToConfirm !== undefined && typed !== p.typeToConfirm;
  return (
    <RichDialog
      open={p.open}
      onOpenChange={(o) => {
        if (!o) setTyped('');
        p.onOpenChange(o);
      }}
      size="sm"
      title={p.title}
      description={p.description}
      meta={p.meta}
      tile={p.tile}
      footerStart={
        <span className="keys">
          <Kbd keys="Esc" />
          Cancel
        </span>
      }
      footer={
        <>
          <D.Close asChild>
            <Button variant="outline" size="lg" autoFocus={danger}>
              Cancel
            </Button>
          </D.Close>
          <Button variant="primary" size="lg" disabled={blocked} busy={p.busy} onClick={p.onConfirm}>
            {p.confirmLabel}
          </Button>
        </>
      }
    >
      {p.children}
      {p.typeToConfirm !== undefined ? (
        <div className="cfm">
          <label htmlFor="h0-cfm">
            Type <code>{p.typeToConfirm}</code> to confirm
          </label>
          <input
            id="h0-cfm"
            className="inp"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      ) : null}
    </RichDialog>
  );
}

// ---- Menu ---------------------------------------------------------------------------------------------------

export type MenuEntry =
  | {
      kind?: 'item';
      label: string;
      icon?: IconName;
      shortcut?: string[];
      /** muted value on the right (`small.d`), e.g. the current language */
      value?: string;
      /** icon on the right (`.k`), e.g. `out` for a page that leaves the app */
      end?: IconName;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | { kind: 'separator' }
  | { kind: 'label'; label: string }
  /** menuitemcheckbox: a small Checkbox (README) */
  | { kind: 'check'; label: string; icon?: IconName; checked: boolean; onCheckedChange: (v: boolean) => void }
  /** menuitemradio: `.ck` check on the left (README); one of a group is checked */
  | { kind: 'radio'; label: string; checked: boolean; onSelect: () => void }
  /** the account row (`.r.me`): avatar tile, name, a muted line, a role chip */
  | { kind: 'me'; initials: string; name: string; sub?: string; chip?: string; onSelect?: () => void };

/** The one menu: glass `.pop`, 32px rows, Kbd shortcuts, destructive rows last after a separator. */
export function Menu({
  trigger,
  items,
  align = 'end',
  side = 'bottom',
  header,
}: {
  trigger: ReactNode;
  items: MenuEntry[];
  align?: 'start' | 'end' | 'center';
  side?: 'top' | 'bottom' | 'left' | 'right';
  header?: ReactNode;
}) {
  return (
    <M.Root modal={false}>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content
          className="pop h0-menu"
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={8}
          onClick={keepClick}
        >
          {header}
          {menuRows(M, items)}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

/** Menu rows, shared by the dropdown Menu and the right-click ContextMenu (same Radix part names). */
type Parts = typeof M | typeof C;
function menuRows(P: Parts, items: MenuEntry[]) {
  const X = P as typeof M;
  return items.map((it, i) => {
    const key = `${i}-${'label' in it ? it.label : 'sep'}`;
    if (it.kind === 'separator')
      return (
        <X.Separator key={key} asChild>
          <hr />
        </X.Separator>
      );
    if (it.kind === 'label')
      return (
        <X.Label key={key} className="ml">
          {it.label}
        </X.Label>
      );
    if (it.kind === 'check')
      return (
        <X.CheckboxItem
          key={key}
          className="r"
          checked={it.checked}
          onSelect={(e) => e.preventDefault()}
          onCheckedChange={(v) => it.onCheckedChange(v === true)}
        >
          <span className={cn('cb', it.checked && 'on')} aria-hidden="true" />
          {it.icon ? <Icon name={it.icon} size={16} /> : null}
          {it.label}
        </X.CheckboxItem>
      );
    if (it.kind === 'radio')
      return (
        <X.Item key={key} className="r" role="menuitemradio" aria-checked={it.checked} onSelect={it.onSelect}>
          <span className="ck">{it.checked ? <Icon name="check" size={14} /> : null}</span>
          {it.label}
        </X.Item>
      );
    if (it.kind === 'me')
      return (
        <X.Item key={key} className="r me" onSelect={it.onSelect}>
          <span className="av" aria-hidden="true">
            {it.initials}
          </span>
          <span style={{ minWidth: 0 }}>
            <b>{it.name}</b>
            {it.sub ? <small>{it.sub}</small> : null}
          </span>
          {it.chip ? <span className="chip">{it.chip}</span> : null}
        </X.Item>
      );
    return (
      <X.Item key={key} className={cn('r', it.danger && 'dgr')} disabled={it.disabled} onSelect={it.onSelect}>
        {it.icon ? <Icon name={it.icon} size={16} /> : null}
        {it.label}
        {it.value ? <small className="d">{it.value}</small> : null}
        {it.shortcut ? (
          <span className="k">
            <Kbd keys={it.shortcut} />
          </span>
        ) : it.end ? (
          <span className="k" style={it.value ? { marginInlineStart: 6 } : undefined}>
            <Icon name={it.end} size={14} />
          </span>
        ) : null}
      </X.Item>
    );
  });
}

/**
 * Right-click menu (design system Menu: "the one menu used everywhere (… context menus …)"). Wraps the element that
 * reacts to a right-click or the context-menu key; the same rows as the ⋯ Menu.
 */
export function ContextMenu({ children, items }: { children: ReactNode; items: MenuEntry[] }) {
  return (
    <C.Root modal={false}>
      <C.Trigger asChild>{children}</C.Trigger>
      <C.Portal>
        <C.Content className="pop h0-menu" collisionPadding={8} onClick={keepClick}>
          {menuRows(C, items)}
        </C.Content>
      </C.Portal>
    </C.Root>
  );
}

// ---- Select -------------------------------------------------------------------------------------------------

export interface SelectOption {
  value: string;
  label: string;
  /** Right-side muted value (a version, free space). */
  aside?: string;
  disabled?: boolean;
}

const EMPTY = '__h0_empty__'; // Radix forbids "" as an item value (v1 PITFALLS)

/** One value from a list, in the shared menu surface. Never a native <select>. */
export function Select({
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  label,
  id,
  disabled,
  invalid,
  width,
  inline,
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  /** Accessible name when there is no visible <label for>. */
  label?: string;
  id?: string;
  disabled?: boolean;
  invalid?: boolean;
  width?: number | string;
  /** The compact trigger inside a `.sum` summary row (`.strig.inl`, AdminDialogs "Into nest"). */
  inline?: boolean;
}) {
  const map = (v: string) => (v === '' ? EMPTY : v);
  return (
    <S.Root
      value={value === '' && !options.some((o) => o.value === '') ? undefined : map(value)}
      onValueChange={(v) => onChange(v === EMPTY ? '' : v)}
      disabled={disabled}
    >
      <S.Trigger
        className={cn('strig', inline && 'inl', invalid && 'err')}
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        style={{ width }}
      >
        <S.Value placeholder={<span className="ph">{placeholder}</span>} />
        <S.Icon asChild>
          <span>
            <Icon name="chev" size={16} />
          </span>
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          className="pop slist"
          position="popper"
          sideOffset={6}
          collisionPadding={8}
          onClick={keepClick}
        >
          <S.Viewport className="sv">
            {options.map((o) => (
              <S.Item key={o.value} value={map(o.value)} disabled={o.disabled} className="r">
                <S.ItemText>{o.label}</S.ItemText>
                {o.aside ? <small>{o.aside}</small> : null}
                <S.ItemIndicator className="ind">
                  <Icon name="check" size={14} />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}

/**
 * A `.pop` surface anchored to its trigger (SoftwarePicker and other pick-in-place panels). Esc closes and returns
 * focus to the trigger; under 860px the content is pinned to the bottom as a sheet (`.h0-popsheet`).
 */
export function Popover(p: {
  trigger: ReactNode;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  label: string;
  className?: string;
  align?: 'start' | 'center' | 'end';
  children: ReactNode;
}) {
  return (
    <Po.Root open={p.open} onOpenChange={p.onOpenChange}>
      <Po.Trigger asChild>{p.trigger}</Po.Trigger>
      <Po.Portal>
        <Po.Content
          className={cn('pop h0-popsheet', p.className)}
          aria-label={p.label}
          align={p.align ?? 'start'}
          sideOffset={6}
          collisionPadding={16}
          style={{ zIndex: 55 }}
          onClick={keepClick}
        >
          {p.children}
        </Po.Content>
      </Po.Portal>
    </Po.Root>
  );
}

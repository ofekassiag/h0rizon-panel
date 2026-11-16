// Shared parts of the Settings page (design system ServerSettings): the save-bar registry, `.frow` rows,
// `.ig2` number fields with a unit, and the "is it dirty" helper.
import type { ApiServer } from '@h0/core/api/types';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useRef } from 'react';

export interface Pending {
  /** what changed, for "Unsaved changes · …" */
  labels: string[];
  save: () => Promise<void>;
  discard: () => void;
  /** saving it needs a restart to take effect */
  restart?: boolean;
}

export const SaveCtx = createContext<{ set: (id: string, p: Pending | null) => void } | null>(null);

/** Registers a section's unsaved fields with the page's save bar (none = unregistered). */
export function usePending(id: string, p: Pending) {
  const ctx = useContext(SaveCtx);
  const ref = useRef(p);
  ref.current = p;
  const key = p.labels.join('|');
  useEffect(() => {
    if (!ctx) return;
    ctx.set(
      id,
      key
        ? {
            labels: ref.current.labels,
            restart: ref.current.restart,
            save: () => ref.current.save(),
            discard: () => ref.current.discard(),
          }
        : null,
    );
  }, [ctx, id, key]);
  useEffect(() => () => ctx?.set(id, null), [ctx, id]);
}

export function Section({
  id,
  title,
  sub,
  action,
  danger,
  children,
}: {
  id: string;
  title: string;
  sub: ReactNode;
  action?: ReactNode;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={danger ? 'acard sst-dz' : 'acard'} id={`set-${id}`} aria-labelledby={`set-${id}-h`}>
      <div className="acard-h">
        <div className="grow">
          <h3 id={`set-${id}-h`} tabIndex={-1}>
            {title}
          </h3>
          <small>{sub}</small>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
  wide,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  wide?: ReactNode;
}) {
  return (
    <div className="frow">
      <div className="fl2">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="ctl">{children}</div>
      {wide}
    </div>
  );
}

export function Unit({
  label,
  unit,
  value,
  onChange,
  disabled,
  width = 140,
  min,
  max,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  width?: number;
  min?: number;
  max?: number;
}) {
  return (
    <div className="ig2" style={{ flex: `0 0 ${width}px` }}>
      <input
        value={value}
        aria-label={label}
        inputMode="numeric"
        disabled={disabled}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
      />
      <span>{unit}</span>
    </div>
  );
}

/** Invalidates the server after a save so the header and other pages see the change. */
export function useRefreshServer(s: ApiServer) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['server', s.uuid_short] });
}

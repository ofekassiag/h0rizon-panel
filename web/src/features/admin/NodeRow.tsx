// A node as a pickable row with its free memory and disk (design system AdminCreateServer's placement rows). Used by
// Admin › Transfer; it moved here when Create server became the shadcn Focus wizard (features/admin/create/).
import { Icon } from '@h0/ds';
import type { ReactNode } from 'react';
import type { NodeLive } from './api';

const gib = (b: number) => `${Math.max(0, Math.round(b / 1024 ** 3))} GB free`;
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');

function PickRow({
  icon,
  avatar,
  title,
  sub,
  checked,
  first,
  disabled,
  children,
  onPick,
}: {
  icon?: 'layers' | 'box' | 'panel';
  avatar?: string;
  title: string;
  sub: ReactNode;
  checked: boolean;
  first?: boolean;
  disabled?: boolean;
  children?: ReactNode;
  onPick: () => void;
}) {
  return (
    <div
      className={disabled ? 'pick-r dis' : 'pick-r'}
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={checked || first ? 0 : -1}
      onClick={() => !disabled && onPick()}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !disabled) {
          e.preventDefault();
          onPick();
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const sib = (
            e.key === 'ArrowDown'
              ? e.currentTarget.nextElementSibling
              : e.currentTarget.previousElementSibling
          ) as HTMLElement | null;
          sib?.focus();
        }
      }}
    >
      {avatar ? (
        <span className="aic" aria-hidden="true" style={{ fontSize: 12, fontWeight: 600 }}>
          {avatar}
        </span>
      ) : (
        <span className="aic">
          <Icon name={icon ?? 'box'} size={16} />
        </span>
      )}
      <div className="grow">
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      {children}
      <span className={checked ? 'rad on' : 'rad'} />
    </div>
  );
}

export function NodeRow({
  n,
  checked,
  first,
  onPick,
}: {
  n: NodeLive;
  checked: boolean;
  first: boolean;
  onPick: () => void;
}) {
  const s = n.stats;
  const off = n.node.maintenance_enabled || n.node.deployment_enabled === false || !s;
  const memV = s ? Math.round((s.memory.used / s.memory.total) * 100) : 0;
  const diskV = s ? Math.round((s.disk.used / s.disk.total) * 100) : 0;
  const servers = Object.keys(n.resources ?? {}).length;
  return (
    <PickRow
      icon="panel"
      title={n.node.name}
      sub={
        !s
          ? 'Not answering'
          : n.node.deployment_enabled === false
            ? 'Deployment off'
            : `${servers} ${servers === 1 ? 'server' : 'servers'}`
      }
      checked={checked}
      first={first && !off}
      disabled={off}
      onPick={onPick}
    >
      {n.node.maintenance_enabled ? <span className="chip">Maintenance</span> : null}
      {s ? (
        <>
          <span className="x" style={{ width: 120 }}>
            <span className={mtr(memV)} style={{ ['--v' as string]: `${memV}%` }}>
              <i />
              {gib(s.memory.total - s.memory.used)}
            </span>
          </span>
          <span className="x" style={{ width: 120 }}>
            <span className={mtr(diskV)} style={{ ['--v' as string]: `${diskV}%` }}>
              <i />
              {gib(s.disk.total - s.disk.used)}
            </span>
          </span>
        </>
      ) : null}
    </PickRow>
  );
}

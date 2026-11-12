import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { describeStatus, lockReason, StatusChip } from '@/components/ui/Status';
import { usePower } from '@/features/servers/power';
import { useResources } from '@/lib/api/queries';
import type { ApiServer, PowerState } from '@/lib/api/types';
import { bytes, percent } from '@/lib/format';
import { monogram, tileColor } from '@/lib/hue';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';

export function address(s: ApiServer): string | null {
  return s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : null;
}

/**
 * Dashboard card (Calagopus docs /docs/panel/features/dashboard/servers): power state, name, address,
 * live CPU/RAM, plus Suspended/Transferring/Node maintenance, "Foreign" for servers you only reach as a
 * subuser or admin, and "Resource usage unavailable" when the node can't be reached.
 */
export function ServerCard({
  server,
  selected,
  onSelect,
  actions,
}: {
  server: ApiServer;
  /** When defined, the card shows a selection checkbox (bulk power actions). */
  selected?: boolean;
  onSelect?: () => void;
  /** Extra controls in the card footer (e.g. group ordering / removal). */
  actions?: ReactNode;
}) {
  const res = useResources(server.uuid);
  const r = res.data;
  const info = describeStatus(server, r?.state);
  const cpuLimit = server.limits.cpu || 100;
  const cpu = r ? percent(r.cpu_absolute, cpuLimit) : 0;
  const redact = useRedact((x) => x.on);
  const memLimit = r?.memory_limit_bytes || server.limits.memory * 1024 * 1024;
  const mem = r ? percent(r.memory_bytes, memLimit) : 0;
  return (
    <div className={selected ? 'card sc on' : 'card sc'} style={{ position: 'relative' }}>
      <Link
        className="click"
        to={`/servers/${server.uuid}`}
        aria-label={`${server.name}, ${info.label}`}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          color: 'inherit',
          textDecoration: 'none',
        }}
      >
        <div className="sh2">
          <span className="tile" style={{ background: tileColor(server.name) }}>
            {monogram(server.name)}
          </span>
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{server.name}</b>
            <small>
              {server.egg.name} · {server.node_name}
            </small>
          </div>
          <StatusChip info={info} />
        </div>
        {res.error ? (
          <small className="mute">Resource usage unavailable</small>
        ) : (
          <div className="mini">
            <small>CPU</small>
            <div className="bar" title={`${cpu.toFixed(0)}%`}>
              <i style={{ width: `${cpu}%` }} />
            </div>
            <small>RAM</small>
            <div className="bar" title={r ? `${bytes(r.memory_bytes)} of ${bytes(memLimit)}` : ''}>
              <i style={{ width: `${mem}%` }} />
            </div>
          </div>
        )}
      </Link>
      <div className="hdr" style={{ margin: 0, gap: 6 }}>
        <small className="cap mono grow">
          {redact ? maskAddress(address(server)) || 'No allocation' : (address(server) ?? 'No allocation')}
        </small>
        {!server.is_owner ? (
          <span className="chip" title="Owned by another user; you have access as a subuser or administrator">
            Foreign
          </span>
        ) : null}
        {server.node_maintenance_enabled ? <span className="chip">Node maintenance</span> : null}
        <QuickPower server={server} state={r?.state ?? null} />
        {actions}
        {onSelect ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={!!selected}
            aria-label={`Select ${server.name}`}
            className={selected ? 'cb on' : 'cb'}
            onClick={onSelect}
          />
        ) : null}
      </div>
    </div>
  );
}

/** One-click Start (offline) or Stop (running/starting, confirmed) on the card; hidden when locked or not allowed. */
function QuickPower({ server, state }: { server: ApiServer; state: PowerState | null }) {
  const power = usePower(server.uuid);
  /** The state when we sent an action: stay disabled until the card shows a different one (no double send). */
  const [sentAt, setSentAt] = useState<PowerState | null>(null);
  useEffect(() => {
    if (sentAt && state !== sentAt) setSentAt(null);
  }, [state, sentAt]);
  const send = (action: 'start' | 'stop') =>
    power.mutate(action, { onSuccess: () => setSentAt(state), onError: () => setSentAt(null) });
  const busy = power.isPending || (sentAt !== null && sentAt === state);
  if (server.is_suspended || lockReason(server) || !state) return null;
  if (state === 'offline' && can(server, 'control.start'))
    return (
      <button
        type="button"
        className="pbtn ol qp"
        aria-label={`Start ${server.name}`}
        disabled={busy}
        onClick={() => send('start')}
      >
        <Icon name="play" size={14} /> Start
      </button>
    );
  if ((state === 'running' || state === 'starting') && can(server, 'control.stop'))
    return (
      <button
        type="button"
        className="pbtn ol qp"
        aria-label={`Stop ${server.name}`}
        disabled={busy}
        onClick={async () => {
          const ok = await confirmDialog({
            title: `Stop ${server.name}?`,
            message: 'Players are disconnected and the world is saved.',
            confirmLabel: 'Stop',
          });
          if (ok) send('stop');
        }}
      >
        <Icon name="stop" size={14} /> Stop
      </button>
    );
  return null;
}

import { confirmDialog } from '@/components/ui/Dialog';
import type { ApiServer, PowerState } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { type PowerAction, usePower } from './power';

/** State-aware power controls (prototype Console header): Start only offline, Kill unless offline. */
export function PowerButtons({ server, state }: { server: ApiServer; state: PowerState | null | undefined }) {
  const power = usePower(server.uuid);
  const blocked = server.is_suspended || server.status != null;
  const btn = (a: PowerAction, label: string, cls: string, enabled: boolean, perm: string) =>
    can(server, perm) ? (
      <button
        type="button"
        className={`pbtn ${cls}`.trim()}
        disabled={!enabled || blocked || power.isPending}
        onClick={async () => {
          if (
            a === 'kill' &&
            !(await confirmDialog({
              title: 'Forcibly stop the process?',
              message:
                'Killing skips the normal shutdown and can corrupt worlds or plugin data. Use it only when a stop hangs.',
              confirmLabel: 'Kill',
              danger: true,
            }))
          )
            return;
          power.mutate(a);
        }}
      >
        {label}
      </button>
    ) : null;
  return (
    <>
      {btn('start', 'Start', 'pri', state === 'offline', 'control.start')}
      {btn('restart', 'Restart', '', state === 'running', 'control.restart')}
      {btn('stop', 'Stop', '', state === 'running' || state === 'starting', 'control.stop')}
      {btn('kill', 'Kill', 'dng', state != null && state !== 'offline', 'control.stop')}
    </>
  );
}

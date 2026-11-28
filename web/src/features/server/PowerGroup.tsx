// Start / Restart / Stop / Kill as one group (ServerOverview header, pop-out console). Stop, Restart and Kill ask
// first; everything is disabled while Calagopus locks the server.
import type { ApiServer, PowerState } from '@h0/core/api/types';
import { can } from '@h0/core/permissions';
import { lockReason } from '@h0/core/status';
import { ConfirmDialog, Icon, toast } from '@h0/ds';
import { useRef, useState } from 'react';
import { usePower } from '@/api/queries';

/** `compact` (the Variant 9 tab bar): only the buttons that do something now — Start when it is off, Restart and
 *  Stop while it runs, Kill while it is stopping. */
export function PowerGroup({
  s,
  power,
  compact = false,
}: {
  s: ApiServer;
  power: PowerState | null;
  compact?: boolean;
}) {
  const m = usePower(s.uuid_short);
  const [ask, setAsk] = useState<'stop' | 'kill' | 'restart' | null>(null);
  // the dialog stays mounted so it can animate out; while it does, it shows the last question asked
  const lastAsk = useRef<'stop' | 'kill' | 'restart'>('stop');
  if (ask) lastAsk.current = ask;
  const shown = ask ?? lastAsk.current;
  const locked = s.is_suspended || lockReason(s) !== null;
  const on = power === 'running' || power === 'starting';
  // compact only once the state is known; without the console socket every button shows, as in the full group
  const brief = compact && power !== null;
  const run = (action: 'start' | 'stop' | 'restart' | 'kill') =>
    m.mutate(action, {
      onSuccess: () =>
        toast({ title: `${action.charAt(0).toUpperCase()}${action.slice(1)} sent to ${s.name}`, tone: 'ok' }),
      onError: (e) => toast({ title: `Couldn’t ${action} ${s.name}`, description: e.message, tone: 'error' }),
    });
  const text = {
    stop: ['Stop', 'Players are disconnected. The world is saved first.', 'Stop server'],
    restart: ['Restart', 'Players are disconnected for a moment while it restarts.', 'Restart server'],
    kill: [
      'Kill',
      'Kill ends the process at once without saving. Use it only when Stop doesn’t work.',
      'Kill server',
    ],
  } as const;
  return (
    <>
      <div className={compact ? 'pgrp h0-pgc' : 'pgrp'} role="group" aria-label="Power">
        <button
          hidden={brief && on}
          type="button"
          disabled={locked || on || !can(s, 'control.start') || m.isPending}
          onClick={() => run('start')}
        >
          <Icon name="play" size={14} />
          Start
        </button>
        <button
          type="button"
          disabled={locked || !on || !can(s, 'control.restart') || m.isPending}
          hidden={brief && !on}
          onClick={() => setAsk('restart')}
        >
          <Icon name="refresh" size={14} />
          Restart
        </button>
        <button
          type="button"
          disabled={locked || !on || !can(s, 'control.stop') || m.isPending}
          hidden={brief && !on}
          onClick={() => setAsk('stop')}
        >
          <Icon name="stop" size={14} />
          Stop
        </button>
        <button
          type="button"
          className="kill"
          hidden={brief && power !== 'stopping'}
          disabled={locked || power === 'offline' || !can(s, 'control.stop') || m.isPending}
          onClick={() => setAsk('kill')}
        >
          Kill
        </button>
      </div>
      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(o) => !o && setAsk(null)}
        tone={shown === 'kill' ? 'bad' : 'warn'}
        icon={shown === 'restart' ? 'refresh' : 'stop'}
        title={`${text[shown][0]} ${s.name}?`}
        description={text[shown][1]}
        confirmLabel={text[shown][2]}
        onConfirm={() => {
          if (ask) run(ask);
          setAsk(null);
        }}
      />
    </>
  );
}

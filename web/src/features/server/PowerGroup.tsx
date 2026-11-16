// Start / Restart / Stop / Kill as one group (ServerOverview header, pop-out console). Stop, Restart and Kill ask
// first; everything is disabled while Calagopus locks the server.
import type { ApiServer, PowerState } from '@h0/core/api/types';
import { can } from '@h0/core/permissions';
import { lockReason } from '@h0/core/status';
import { ConfirmDialog, Icon, toast } from '@h0/ds';
import { useState } from 'react';
import { usePower } from '@/api/queries';

export function PowerGroup({ s, power }: { s: ApiServer; power: PowerState | null }) {
  const m = usePower(s.uuid_short);
  const [ask, setAsk] = useState<'stop' | 'kill' | 'restart' | null>(null);
  const locked = s.is_suspended || lockReason(s) !== null;
  const on = power === 'running' || power === 'starting';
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
      <div className="pgrp" role="group" aria-label="Power">
        <button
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
          onClick={() => setAsk('restart')}
        >
          <Icon name="refresh" size={14} />
          Restart
        </button>
        <button
          type="button"
          disabled={locked || !on || !can(s, 'control.stop') || m.isPending}
          onClick={() => setAsk('stop')}
        >
          <Icon name="stop" size={14} />
          Stop
        </button>
        <button
          type="button"
          className="kill"
          disabled={locked || power === 'offline' || !can(s, 'control.stop') || m.isPending}
          onClick={() => setAsk('kill')}
        >
          Kill
        </button>
      </div>
      {ask ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setAsk(null)}
          tone={ask === 'kill' ? 'bad' : 'warn'}
          icon={ask === 'restart' ? 'refresh' : 'stop'}
          title={`${text[ask][0]} ${s.name}?`}
          description={text[ask][1]}
          confirmLabel={text[ask][2]}
          onConfirm={() => {
            run(ask);
            setAsk(null);
          }}
        />
      ) : null}
    </>
  );
}

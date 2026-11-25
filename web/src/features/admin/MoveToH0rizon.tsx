// Admin "Move to H0rizon" (plan §1.3): a confirm dialog (what happens, which servers are skipped and why), then the
// progress tray (D8) moves the servers one at a time (each takes a full backup first). "Move back" on a moved
// server's page undoes it. Flows in ./move.ts.
import type { AdminServer } from '@h0/core/api/types';
import { Alert, Button, ConfirmDialog, Icon, RichDialog, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ServerIcon } from '@/shell/ServerIcon';
import { cannotMove, findH0Egg, moveBack, moveToH0rizon, onH0, readMoveRecord } from './move';
import { runInTray } from './Tray';

export const useH0Egg = (enabled: boolean) =>
  useQuery({
    queryKey: ['admin', 'eggs', 'h0rizon'],
    queryFn: findH0Egg,
    enabled,
    staleTime: 600_000,
    retry: false,
  });

const STEPS = [
  'Stops it and makes a full backup',
  'Moves its files into an instance called “main”',
  'Switches it to the H0rizon launcher (no files are deleted)',
];

export function MoveDialog({
  servers,
  open,
  onOpenChange,
  onStarted,
}: {
  servers: AdminServer[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onStarted?: () => void;
}) {
  const qc = useQueryClient();
  const egg = useH0Egg(open);
  const go = servers.filter((s) => !cannotMove(s));
  const skip = servers.filter((s) => cannotMove(s));
  const one = servers.length === 1 ? servers[0] : undefined;
  const start = () => {
    const e = egg.data;
    if (!e || !go.length) return;
    onOpenChange(false);
    onStarted?.();
    void runInTray(
      `Moving ${go.length} ${go.length === 1 ? 'server' : 'servers'} to H0rizon`,
      go.map((s) => ({ id: s.uuid, name: s.name, s })),
      async ({ s }, report) => {
        const r = await moveToH0rizon(s, e, { onStep: report });
        return `${r.moved} items moved`;
      },
      1,
    ).then(async (failed) => {
      toast(
        failed.length
          ? { title: `${failed.length} of ${go.length} didn’t move`, tone: 'error' }
          : {
              title: go.length === 1 ? `${go[0]?.name} runs any software now` : 'They run any software now',
              tone: 'ok',
            },
      );
      await qc.invalidateQueries({ queryKey: ['admin'] });
    });
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="layers"
      tile={one ? <ServerIcon id={one.uuid} name={one.name} decorative /> : false}
      title={one ? `Move ${one.name} to H0rizon` : `Move ${servers.length} servers to H0rizon`}
      description="Then any software installs from Settings › Software: Paper, Fabric, Forge, Velocity and more. Worlds, plugins and settings come along."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!egg.data || !go.length}
            busy={egg.isPending}
            onClick={start}
          >
            {go.length > 1 ? `Move ${go.length} servers` : 'Move'}
          </Button>
        </>
      }
    >
      {egg.isError || (egg.isSuccess && !egg.data) ? (
        <Alert tone="warn" icon="layers" title="The H0rizon egg isn’t imported yet">
          Import <span className="mono">egg-h0rizon-minecraft.json</span> under{' '}
          <Link to="/manage/eggs">Nests & eggs</Link> first.
        </Alert>
      ) : null}
      <div className="mrv-ck">
        {STEPS.map((t) => (
          <div key={t}>
            <Icon name="check" size={14} />
            <span>{t}</span>
          </div>
        ))}
      </div>
      <span className="hint">
        Players can’t join for a few minutes while it moves. You can move it back from its page.
      </span>
      {skip.length ? (
        <span className="hint">
          Skipped:{' '}
          {skip.map((s, i) => (
            <span key={s.uuid}>
              {i ? '; ' : ''}
              <b>{s.name}</b> ({cannotMove(s)})
            </span>
          ))}
        </span>
      ) : null}
    </RichDialog>
  );
}

/** The admin server page's row: Move to H0rizon on a stock egg, Move back on a server the panel moved. */
export function MoveRow({ s }: { s: AdminServer }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [back, setBack] = useState(false);
  const moved = onH0(s);
  const rec = useQuery({
    queryKey: ['admin', 'server', s.uuid, 'moved'],
    queryFn: () => readMoveRecord(s.uuid),
    enabled: moved,
    retry: false,
  });
  if (moved && !rec.data) return null;
  const why = moved ? null : cannotMove(s);
  const undo = () => {
    setBack(false);
    void runInTray(
      `Moving ${s.name} back`,
      [{ id: s.uuid, name: s.name }],
      async (_x, report) => {
        const r = await moveBack(s, { onStep: report });
        return `${r.restored} items back`;
      },
      1,
    ).then(async (failed) => {
      if (!failed.length) toast({ title: `${s.name} is back on ${rec.data?.from.egg_name}`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    });
  };
  return (
    <div className="arow">
      <div className="grow">
        <b>{moved ? 'Moved to H0rizon' : 'Move to H0rizon'}</b>
        <small>
          {moved
            ? `It ran on ${rec.data?.from.egg_name} before. Moving back puts its files where they were.`
            : (why ?? 'Lets it run any Minecraft software. Backs it up first; nothing is deleted.')}
        </small>
      </div>
      {moved ? (
        <Button variant="outline" size="sm" icon="back" onClick={() => setBack(true)}>
          Move back
        </Button>
      ) : (
        <Button variant="outline" size="sm" icon="layers" disabled={!!why} onClick={() => setOpen(true)}>
          Move to H0rizon
        </Button>
      )}
      <MoveDialog servers={[s]} open={open} onOpenChange={setOpen} />
      <ConfirmDialog
        open={back}
        onOpenChange={setBack}
        icon="back"
        tone="warn"
        title={`Move ${s.name} back?`}
        description={`It switches back to ${rec.data?.from.egg_name ?? 'its old setup'} and its files go back where they were. Other instances you made stay in the instances folder. Nothing is deleted.`}
        confirmLabel="Move back"
        onConfirm={undo}
      />
    </div>
  );
}

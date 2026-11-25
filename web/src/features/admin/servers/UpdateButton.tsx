// "Update" on a multi-instance server (owner, 2026-11-25): installs the newest stable MCJars build of the active
// instance's software and version, the same way the server's Software settings do (installFromMcjars: stop, swap
// the jar, start again if it was running). Asks first, since the server stops while it installs.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { ConfirmDialog, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { installFromMcjars, instancesKey } from '@/features/instances/api';
import { ServerIcon } from '@/shell/ServerIcon';
import { Badge } from '../ui-shad/badge';
import type { SoftwareNext } from './data';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Installs `next` into the server's active instance, as Settings › Software does: the egg's Java images are passed,
 *  so a build that needs another Java switches image instead of failing (admins may call client routes for any
 *  server). It starts again if `running`. */
export async function updateServer(
  s: AdminServer,
  next: SoftwareNext,
  running: boolean,
  onStep: (t: string) => void,
) {
  const cs = await unwrap(
    api.GET('/api/client/servers/{server}', { params: { path: { server: s.uuid_short } } }),
  );
  await installFromMcjars(s.uuid_short, {
    slug: next.slug,
    type: next.type,
    software: next.software,
    version: next.version,
    build: next.build,
    java: null,
    active: true,
    currentImage: cs.server.image,
    images: Object.values(cs.server.egg?.docker_images ?? {}),
    canImage: true,
    start: running,
    onStep,
  });
}

export function UpdateButton({
  s,
  next,
  running,
  label,
  children,
}: {
  s: AdminServer;
  next: SoftwareNext;
  running: boolean;
  /** what runs now, "Paper 26.3" */
  label: string;
  children: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const step = (t: string) => toast({ title: `${s.name}: ${t}`, tone: 'working' });
    try {
      await updateServer(s, next, running, step);
      toast({
        title: `${s.name} is on build ${next.number}`,
        description: running ? 'It’s starting again.' : 'Start it when you’re ready.',
        tone: 'ok',
      });
      setOpen(false);
    } catch (e) {
      toast({ title: 'The update didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: instancesKey(s.uuid_short) });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    }
  };
  return (
    <>
      <Badge variant="outline" className="border-brand/40 text-brand" asChild>
        <button
          type="button"
          title={`Update to build ${next.number}`}
          className="cursor-pointer transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-brand/10 active:scale-[0.96] motion-reduce:active:scale-100"
          onDoubleClick={stop}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        >
          {children}
        </button>
      </Badge>
      {/* React events bubble out of the dialog's portal: keep its clicks and keys away from the table row */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: only stops propagation */}
      <span
        className="contents"
        onClick={stop}
        onDoubleClick={stop}
        onContextMenu={stop}
        onPointerDown={stop}
        onKeyDown={stop}
      >
        <ConfirmDialog
          open={open}
          onOpenChange={(o) => !busy && setOpen(o)}
          title={`Update ${s.name} to build ${next.number}?`}
          description={
            running
              ? `${label} stops while the new build installs, then starts again. Worlds and files stay.`
              : `${label} gets the new build. Worlds and files stay.`
          }
          tile={<ServerIcon id={s.uuid} name={s.name} decorative />}
          confirmLabel="Update"
          busy={busy}
          onConfirm={() => void go()}
        />
      </span>
    </>
  );
}

// "Update" on a multi-instance server (owner, 2026-11-25): installs the newest stable MCJars build of the active
// instance's software and version, the same way the server's Software settings do (installFromMcjars: stop, swap
// the jar, start again if it was running). Asks first in a popover by the badge (owner, 2026-11-25: "instead of a
// dialog make it a popover"): the builds it skips on a track, what happens to the server, Not now / Update, and then
// a done state in place.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Check, LoaderCircle } from 'lucide-react';
import { Popover as P } from 'radix-ui';
import { useState } from 'react';
import { installFromMcjars, instancesKey } from '@/features/instances/api';
import { Badge } from '../ui-shad/badge';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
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
  const [phase, setPhase] = useState<'ask' | 'busy' | 'done'>('ask');
  const [step, setStep] = useState<string | null>(null);
  const go = async () => {
    setPhase('busy');
    try {
      await updateServer(s, next, running, setStep);
      setPhase('done');
    } catch (e) {
      setPhase('ask');
      toast({ title: 'The update didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setStep(null);
      await qc.invalidateQueries({ queryKey: instancesKey(s.uuid_short) });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    }
  };
  const title = `Update ${s.name} to build ${next.number}`;
  return (
    <P.Root
      open={open}
      onOpenChange={(o) => {
        if (phase === 'busy') return;
        // back to the question on every open (not on close, so the done state doesn't flash while it leaves)
        if (o) setPhase('ask');
        setOpen(o);
      }}
    >
      <Badge variant="outline" className="border-brand/40 text-brand" asChild>
        <P.Trigger
          title={title}
          className="cursor-pointer transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-brand/10 active:scale-[0.96] data-[state=open]:bg-brand/10 motion-reduce:active:scale-100"
          onDoubleClick={stop}
          onClick={stop}
        >
          {children}
        </P.Trigger>
      </Badge>
      <P.Portal>
        <P.Content
          aria-label={title}
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          // React events bubble out of the portal: keep its clicks and keys away from the table row
          onClick={stop}
          onDoubleClick={stop}
          onContextMenu={stop}
          onPointerDown={stop}
          onKeyDown={stop}
          className="h0-shad h0-popover z-50 w-[19rem] origin-(--radix-popover-content-transform-origin) rounded-2xl border bg-popover p-4 text-popover-foreground shadow-xl outline-none"
        >
          {phase === 'done' ? (
            <div className="flex flex-col items-center px-2 pt-1 pb-0.5 text-center" role="status">
              <span className="anim-pop grid size-8 place-items-center rounded-full bg-success text-black">
                <Check className="size-4" strokeWidth={3} />
              </span>
              <p className="mt-3 font-medium text-[15px]">
                {s.name} is on build {next.number}
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                {running ? 'It’s starting again.' : 'Start it when you’re ready.'}
              </p>
              <div className="mt-4 flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
                  Done
                </Button>
                <Button variant="secondary" size="sm" asChild>
                  <Link to="/servers/$id" params={{ id: s.uuid_short }}>
                    Open console
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-[14px]">New build</p>
                <p className="truncate text-[13px] text-muted-foreground">{label}</p>
              </div>
              <Track from={next.from} steps={next.steps} />
              <dl className="mt-3 space-y-1.5 border-t pt-3 text-[13px]">
                <Row dot="bg-muted-foreground/40" k="Running now">
                  {next.from != null ? `build ${next.from}` : 'unknown'}
                </Row>
                <Row dot="bg-brand" k="Newest" tone="text-brand">
                  build {next.number}
                </Row>
                <Row dot={running ? 'bg-warning' : 'bg-muted-foreground/40'} k="The server">
                  {running ? 'Stops, then starts again' : 'Stays stopped'}
                </Row>
              </dl>
              <p className="mt-2.5 text-[12px] text-muted-foreground leading-snug">
                {phase === 'busy' && step ? step : 'Worlds, plugins and settings stay as they are.'}
              </p>
              <div className="mt-3.5 flex justify-end gap-2">
                <P.Close asChild>
                  <Button variant="secondary" size="sm" disabled={phase === 'busy'}>
                    Not now
                  </Button>
                </P.Close>
                <Button size="sm" disabled={phase === 'busy'} onClick={() => void go()}>
                  {phase === 'busy' ? <LoaderCircle className="animate-spin" /> : null}
                  {phase === 'busy' ? 'Updating…' : 'Update'}
                </Button>
              </div>
            </>
          )}
          <P.Arrow width={14} height={7} className="fill-popover" />
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

/** The installed build on the left, each newer stable build a dot, the newest a ring on the right. */
function Track({ from, steps }: { from: number | null; steps: number[] }) {
  const to = steps[steps.length - 1] ?? 0;
  const lo = from ?? steps[0] ?? 0;
  const span = Math.max(1, to - lo);
  const at = (n: number) => `${((n - lo) / span) * 100}%`;
  const n = steps.length;
  return (
    <div
      role="img"
      aria-label={`${n} newer ${n === 1 ? 'build' : 'builds'}${from != null ? `, from ${from}` : ''} to ${to}`}
      className="mt-3"
    >
      <div className="relative mx-1.5 h-3">
        <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
        <span className="absolute top-1/2 right-0 left-2 h-px -translate-y-1/2 border-brand/50 border-t border-dashed" />
        {from != null ? (
          <span className="absolute top-1/2 left-0 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground" />
        ) : null}
        {steps.slice(0, -1).map((b) => (
          <span
            key={b}
            className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/70"
            style={{ left: at(b) }}
          />
        ))}
        <span className="absolute top-1/2 right-0 size-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-brand ring-4 ring-brand/20" />
      </div>
      <div
        className={cn(
          'mt-1.5 flex font-mono text-[11px] text-muted-foreground',
          from != null ? 'justify-between' : 'justify-end',
        )}
      >
        {from != null ? <span>{from}</span> : null}
        <span className="text-brand">{to}</span>
      </div>
    </div>
  );
}

function Row({
  dot,
  k,
  tone,
  children,
}: {
  dot: string;
  k: string;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      <dt className="flex-1 text-muted-foreground">{k}</dt>
      <dd className={cn('font-medium tabular-nums', tone)}>{children}</dd>
    </div>
  );
}

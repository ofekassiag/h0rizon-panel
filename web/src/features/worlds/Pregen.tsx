// Worlds › pre-generation (design system Worlds `.wd-pg`; REBUILD_PLAN §4.6 "Pre-generation": Chunky through the
// console, no extension). Offered only when Chunky is in plugins/ or mods/ of the game root; otherwise the card points
// to Chunky in the Marketplace. Start / Pause / Resume / Stop send Chunky's commands over the console socket, and the
// progress is read back from Chunky's console lines (@h0/core/extras `chunkyState`, [Unverified] message format).
import type { ApiServer } from '@h0/core/api/types';
import { CHUNKY, chunksFor, chunkyStart, chunkyState, hasChunky } from '@h0/core/extras';
import { at } from '@h0/core/minecraft/gameRoot';
import type { WorldInfo } from '@h0/core/minecraft/world';
import { can } from '@h0/core/permissions';
import { Button, ConfirmDialog, Field, Icon, Input, RichDialog, toast } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { fileListQuery } from '@/features/files/queries';

const fmt = (n: number) => n.toLocaleString('en-US').replace(/,/g, ' ');
const left = (secs: number | null) =>
  secs == null ? null : secs < 90 ? 'about a minute left' : `about ${Math.round(secs / 60)} min left`;

export function Pregen({
  s,
  home,
  level,
  info,
  running,
  lines,
  send,
}: {
  s: ApiServer;
  home: string;
  level: string;
  info: WorldInfo | null;
  running: boolean;
  /** console lines, plain text */
  lines: readonly string[];
  send: (command: string) => boolean;
}) {
  const id = s.uuid_short;
  const readable = can(s, 'files.read') && !s.is_suspended;
  const plugins = useQuery({ ...fileListQuery(id, at(home, 'plugins')), enabled: readable });
  const mods = useQuery({ ...fileListQuery(id, at(home, 'mods')), enabled: readable });
  const names = [...(plugins.data?.entries ?? []), ...(mods.data?.entries ?? [])].map((e) => e.name);
  const present = hasChunky(names);
  const state = useMemo(() => chunkyState(lines), [lines]);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const border = info?.border && info.border.size < 59_000_000 ? info.border : null;
  const [radius, setRadius] = useState<string>(String(border ? Math.round(border.size / 2) : 2000));
  const canRun = can(s, 'control.console') && running;
  if (!readable || plugins.isPending || mods.isPending) return null;

  const run = (cmds: string[]) => {
    for (const c of cmds) {
      if (!send(c)) {
        toast({ title: 'The console isn’t connected', description: 'Try again in a moment.', tone: 'error' });
        return false;
      }
    }
    return true;
  };

  if (!present)
    return (
      <section className="wd-pg">
        <span className="ic">
          <Icon name="map" size={20} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="pgt">
            <b>Pre-generate the world</b>
          </div>
          <span className="hint">
            Generating chunks ahead of time stops lag when players explore. Install Chunky (a free plugin or
            mod) and it shows up here.
          </span>
        </div>
        <div className="ex" style={{ gap: 8 }}>
          <Link
            className="pbtn ol"
            to="/market/$provider/$id"
            params={{ provider: 'modrinth', id: 'chunky' }}
          >
            Find Chunky
          </Link>
        </div>
      </section>
    );

  const live = state && (state.status === 'running' || state.status === 'paused') ? state : null;
  const pct = live?.percent ?? null;
  const total = live?.chunks != null && pct ? Math.round((live.chunks / pct) * 100) : null;
  const r = Number(radius);
  const startNow = () => {
    try {
      const cmds = chunkyStart(
        level,
        { x: border?.x ?? info?.spawn?.x ?? 0, z: border?.z ?? info?.spawn?.z ?? 0 },
        r,
      );
      if (run(cmds)) {
        setStarting(false);
        toast({
          title: 'Pre-generation started',
          description: 'Progress shows here from the console.',
          tone: 'working',
        });
      }
    } catch (e) {
      toast({ title: 'Couldn’t start it', description: (e as Error).message, tone: 'error' });
    }
  };
  return (
    <section className="wd-pg">
      <span className="ic">
        <Icon name="map" size={20} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div className="pgt">
          <b>
            {live
              ? border
                ? 'Pre-generating to the border'
                : `Pre-generating ${live.world ?? level}`
              : 'Pre-generate the world'}
          </b>
          {live ? (
            <span className="cn-st">
              <span className={`dot ${live.status === 'running' ? 'starting' : ''}`} />
              {live.status === 'running' ? 'Running' : 'Paused'}
            </span>
          ) : state?.status === 'done' ? (
            <span className="cn-st">
              <span className="dot running" />
              Finished
            </span>
          ) : null}
          {live && pct !== null ? (
            <small>
              {Math.round(pct)} %{live.status === 'running' && left(live.eta) ? ` · ${left(live.eta)}` : ''}
            </small>
          ) : null}
        </div>
        {live ? (
          <>
            <div
              className="bar"
              role="progressbar"
              aria-valuenow={Math.round(pct ?? 0)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Pre-generation"
            >
              <i style={{ width: `${pct ?? 0}%` }} />
            </div>
            <span className="hint">
              {live.chunks != null ? `${fmt(live.chunks)}${total ? ` of ${fmt(total)}` : ''} chunks. ` : ''}
              Players can keep playing while it runs.
            </span>
          </>
        ) : (
          <span className="hint">
            {state?.status === 'done'
              ? `Chunky finished ${state.world ?? 'the world'}. `
              : 'Chunky is installed. '}
            {running
              ? 'Generate chunks ahead of time so exploring doesn’t lag.'
              : 'Start the server to pre-generate.'}
          </span>
        )}
      </div>
      <div className="ex" style={{ gap: 8 }}>
        {live ? (
          <>
            <Button
              variant="outline"
              disabled={!canRun}
              onClick={() => run(live.status === 'running' ? CHUNKY.pause : CHUNKY.resume)}
            >
              {live.status === 'running' ? 'Pause' : 'Resume'}
            </Button>
            <Button variant="ghost" className="dng" disabled={!canRun} onClick={() => setStopping(true)}>
              Stop
            </Button>
          </>
        ) : (
          <Button variant="outline" icon="play" disabled={!canRun} onClick={() => setStarting(true)}>
            Pre-generate…
          </Button>
        )}
      </div>
      <RichDialog
        open={starting}
        onOpenChange={setStarting}
        size="sm"
        icon="map"
        title={`Pre-generate ${level}`}
        description={
          border
            ? 'Out to the world border by default. Players can keep playing; it takes a while.'
            : 'A square around the spawn. Players can keep playing; it takes a while.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setStarting(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!(r >= 16 && r <= 1_000_000)} onClick={startNow}>
              Start
            </Button>
          </>
        }
      >
        <Field
          label="Radius in blocks"
          hint={r >= 16 ? `About ${fmt(chunksFor(r))} chunks.` : 'At least 16 blocks.'}
        >
          {({ id: fid }) => (
            <Input
              id={fid}
              inputMode="numeric"
              value={radius}
              onChange={(e) => setRadius(e.target.value.replace(/[^\d]/g, ''))}
            />
          )}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        icon="stop"
        tone="bad"
        title="Stop pre-generating?"
        description="What is already generated stays. Starting again begins from the start."
        confirmLabel="Stop pre-generating"
        onConfirm={() => {
          setStopping(false);
          run(CHUNKY.cancel);
        }}
      />
    </section>
  );
}

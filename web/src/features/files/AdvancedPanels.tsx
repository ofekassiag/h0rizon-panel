// The Advanced editor's Backups and Server side panels (design system FileManagerAdvanced: "The activity bar
// switches the side panel: Explorer, Search in files, Backups, Server (restart to apply)"). Backups lists the
// server's latest backups with a running one's progress, Back up now (same request and ignore list as Create backup
// on the Backups tab) and a link to the tab. Server shows the power state, the files saved since it started that
// wait for a restart, and the same power group as the server header.
import type { ApiServer } from '@h0/core/api/types';
import { backupState, STATE_CHIP } from '@h0/core/backups';
import { baseName } from '@h0/core/files';
import { bytes } from '@h0/core/format';
import { can } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { Button, Icon, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PowerGroup } from '@/features/server/PowerGroup';
import { useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { bk, createBackup, useAuto, useBackupTabState } from './BackupsTab';

const SHOWN = 8;

export function BackupsPanel({ s, onOpenTab }: { s: ApiServer; onOpenTab: () => void }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const { backups, running } = useBackupTabState(s);
  const auto = useAuto(s);
  const store = useServerStore();
  const progress = useConsole(store, (x) => x.backups);
  const [busy, setBusy] = useState(false);
  const list = [...(backups.data ?? [])].sort((a, b) => b.created.localeCompare(a.created)).slice(0, SHOWN);
  const now = async () => {
    setBusy(true);
    try {
      await createBackup(id, null, auto.data?.ignored ?? []);
      toast({ title: 'Backup started', description: 'It shows here while it runs.', tone: 'working' });
      await qc.invalidateQueries({ queryKey: bk.all(id) });
    } catch (e) {
      toast({ title: 'Couldn’t start a backup', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="xh">
        <span>Backups</span>
        <Button size="sm" variant="ghost" onClick={onOpenTab}>
          Open all
        </Button>
      </div>
      <div className="h0-axp">
        {can(s, 'backups.create') ? (
          <Button
            size="sm"
            variant="outline"
            icon="shield"
            disabled={running || busy}
            title={running ? 'One backup runs at a time' : undefined}
            onClick={() => void now()}
          >
            Back up now
          </Button>
        ) : null}
        {backups.isPending ? (
          <p className="h0-ide-empty mute">Loading backups…</p>
        ) : list.length ? (
          <ul aria-label="Latest backups">
            {list.map((b) => {
              const st = backupState(b);
              const chip = STATE_CHIP[st];
              const p = progress[b.uuid];
              const pct = p && p.total ? Math.round((p.done / p.total) * 100) : null;
              return (
                <li key={b.uuid}>
                  <span className={`dot ${chip.dot}`} aria-hidden="true" />
                  <span className="grow">
                    <b>{b.name}</b>
                    <small>
                      {st === 'progress'
                        ? pct !== null
                          ? `${pct} % · ${p?.files.toLocaleString('en-US').replace(/,/g, ' ')} files`
                          : chip.label
                        : st === 'ok'
                          ? `${ago(b.created)} · ${bytes(b.bytes)}`
                          : chip.label}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="h0-ide-empty mute">No backups yet.</p>
        )}
      </div>
    </>
  );
}

export function ServerPanel({
  s,
  pending,
  onRestart,
}: {
  s: ApiServer;
  /** files saved while the server ran (they apply after a restart) */
  pending: string[];
  onRestart: () => void;
}) {
  const store = useServerStore();
  const power = useConsole(store, (x) => x.power);
  const label =
    power === 'running'
      ? 'Running'
      : power === 'starting'
        ? 'Starting'
        : power === 'stopping'
          ? 'Stopping'
          : power === 'offline'
            ? 'Offline'
            : 'Unknown';
  const dot =
    power === 'running' ? 'running' : power === 'starting' || power === 'stopping' ? 'starting' : '';
  return (
    <>
      <div className="xh">
        <span>Server</span>
      </div>
      <div className="h0-axp">
        <p className="h0-axp-st">
          <span className={`dot ${dot}`} aria-hidden="true" />
          <b>{s.name}</b>
          <span className="mute">{label}</span>
        </p>
        {pending.length ? (
          <div className="h0-axp-pend">
            <b>Restart to apply</b>
            <small>
              {pending.length === 1
                ? `${baseName(pending[0] ?? '')} was saved while the server ran.`
                : `${pending.length} files were saved while the server ran.`}{' '}
              Most plugins read their settings when the server starts.
            </small>
            <ul aria-label="Saved since the server started">
              {pending.map((p) => (
                <li key={p}>
                  <Icon name="file" size={12} />
                  {baseName(p)}
                </li>
              ))}
            </ul>
            {can(s, 'control.restart') ? (
              <Button size="sm" variant="primary" icon="refresh" onClick={onRestart}>
                Restart now
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="h0-ide-empty mute">
            {power === 'running'
              ? 'Nothing waits for a restart.'
              : 'Saved files apply when the server starts.'}
          </p>
        )}
        <PowerGroup s={s} power={power} />
      </div>
    </>
  );
}

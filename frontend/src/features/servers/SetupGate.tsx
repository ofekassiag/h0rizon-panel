import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ApiError } from '@/lib/api/client';
import { retrySetup } from '@/lib/api/h0rizon';

/**
 * First-run setup screen of a self-serve server (ADR 0006). Calagopus itself locks every route of a server while it
 * installs and after a failed install, so this screen only explains that and offers "Try again". It replaces the
 * page while the lock holds; it never touches servers that weren't made by self-serve.
 */
export function SetupGate({
  serverId,
  name,
  phase,
  canRetry,
  progress,
  log,
  onRetried,
}: {
  serverId: string;
  name: string;
  phase: 'installing' | 'install_failed';
  canRetry: boolean;
  progress: { pct: number; detail: string } | null;
  /** Last lines of the installer output (already stripped of escape codes). */
  log: string[];
  onRetried: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const failed = phase === 'install_failed';
  const retry = async () => {
    setBusy(true);
    setErr(null);
    try {
      await retrySetup(serverId);
      onRetried();
    } catch (e) {
      setErr(
        e instanceof ApiError
          ? e.status === 429
            ? 'Too many tries in a row. Wait a few minutes and try again.'
            : e.messages.join(' ') || 'Could not start the installation again.'
          : 'Could not start the installation again.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="setup-h" style={{ width: '100%', maxWidth: 720, margin: '0 auto' }}>
      <h2 id="setup-h" className="sec2">
        {failed ? `Setting up ${name} didn't finish` : `Setting up ${name}`}
      </h2>
      <p className="mute">
        {failed
          ? 'The installer stopped with an error, so the server stays locked until it succeeds. Nothing else on this panel is affected.'
          : 'The server is being prepared. It unlocks by itself when this is done; you can leave this page open or come back later.'}
      </p>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="ck2 ok">
          <Icon name="check" />
          <span className="grow">Server created and a port reserved</span>
        </div>
        <div className={failed ? 'ck2 no' : 'ck2 wn'} role={failed ? 'alert' : 'status'}>
          <Icon name={failed ? 'x' : 'refresh'} />
          <span className="grow">
            {failed ? 'Installing the launcher failed' : 'Installing the launcher'}
            {progress ? (
              <small className="mute">
                {' '}
                · {progress.pct.toFixed(0)}%{progress.detail ? ` · ${progress.detail}` : ''}
              </small>
            ) : null}
          </span>
        </div>
        {!failed && progress ? (
          <div
            className="bar"
            role="progressbar"
            aria-label="Installation progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.pct)}
          >
            <i style={{ width: `${progress.pct}%` }} />
          </div>
        ) : null}
        <div className="ck2">
          <Icon name="box" />
          <span className="grow mute">Ready: add Minecraft under Instances</span>
        </div>
      </div>

      {log.length ? (
        <div className="term" role="log" style={{ marginTop: 12 }} aria-label="Installer output">
          {log.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: an append-only tail that is replaced wholesale
            <div key={i}>{l}</div>
          ))}
        </div>
      ) : null}

      {err ? (
        <p className="bad" role="alert" style={{ marginTop: 12 }}>
          {err}
        </p>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 16 }}>
        {failed && canRetry ? (
          <button type="button" className="pbtn wh" disabled={busy} onClick={() => void retry()}>
            <Icon name="refresh" size={14} /> Try again
          </button>
        ) : null}
        {failed && !canRetry ? (
          <small className="mute">An administrator has to reset this server.</small>
        ) : null}
        <Link className="pbtn ol" to="/">
          Back to servers
        </Link>
      </div>
    </section>
  );
}

import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Icon } from '@/components/ui/Icon';

/** Replaces React Router's default "Unexpected Application Error" with a DS-styled, recoverable screen. */
export function RouteError() {
  const err = useRouteError();
  const message = isRouteErrorResponse(err)
    ? `${err.status} ${err.statusText}`
    : err instanceof Error
      ? err.message
      : 'Unknown error';
  if (import.meta.env.DEV) console.error(err);
  return (
    <div className="page" role="alert">
      <div className="wrap" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
        <span style={{ color: 'var(--bad)' }}>
          <Icon name="x" size={24} />
        </span>
        <h2>Something went wrong on this page</h2>
        <p className="mute" style={{ maxWidth: 520 }}>
          The rest of the panel still works. Reload to try again, or go back to the dashboard.
        </p>
        <code className="cap" style={{ maxWidth: 560, overflowWrap: 'anywhere' }}>
          {message}
        </code>
        <div className="dacts">
          <button type="button" className="pbtn wh pill" onClick={() => window.location.reload()}>
            Reload
          </button>
          <Link className="pbtn pill" to="/">
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/client';
import { Icon } from './Icon';

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action ? <div style={{ marginTop: 12 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg =
    error instanceof ApiError
      ? error.messages.join(' ') || `Request failed (${error.status})`
      : 'Something went wrong.';
  return (
    <div className="card" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ color: 'var(--bad)' }}>
        <Icon name="x" />
      </span>
      <span className="grow">{msg}</span>
      {onRetry ? (
        <button type="button" className="pbtn ol" onClick={onRetry}>
          <Icon name="refresh" size={14} /> Retry
        </button>
      ) : null}
    </div>
  );
}

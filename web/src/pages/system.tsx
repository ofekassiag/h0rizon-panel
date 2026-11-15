// Not found, route error and hand-off pages, built from the design system's EmptyState.
import { isChunkError } from '@h0/core/chunks';
import { Button, EmptyState } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { CLASSIC } from '@/app/handoff';
import { useT } from '@/i18n';

export function NotFound() {
  const t = useT();
  return (
    <main id="main" className="h0-page" tabIndex={-1}>
      <EmptyState
        icon="search"
        title={t('nf.title')}
        actions={
          <Link to="/" className="pbtn wh">
            {t('nf.home')}
          </Link>
        }
      >
        {t('nf.body')}
      </EmptyState>
    </main>
  );
}

const RELOAD_KEY = 'h0:chunk-reload';

export function RouteError({ error, reset }: { error: unknown; reset: () => void }) {
  const t = useT();
  // A deploy replaced the script chunks: reload once (v1 behaviour), never loop.
  if (isChunkError(error) && typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      if (!sessionStorage.getItem(RELOAD_KEY)) {
        sessionStorage.setItem(RELOAD_KEY, '1');
        location.reload();
        return null;
      }
    } catch {
      /* storage unavailable: don't loop */
    }
  }
  return (
    <main id="main" className="h0-page" tabIndex={-1}>
      <EmptyState
        icon="x"
        title={t('err.title')}
        actions={
          <>
            <Button variant="primary" onClick={reset}>
              {t('err.retry')}
            </Button>
            <Button variant="outline" onClick={() => location.reload()}>
              {t('err.reload')}
            </Button>
          </>
        }
      >
        {t('err.body')}
      </EmptyState>
    </main>
  );
}

/** Shown where a section isn't built yet: one click to the same job on the classic panel. */
export function Handoff({ href }: { href: string }) {
  const t = useT();
  return (
    <EmptyState
      icon="out"
      title={t('handoff.title')}
      actions={
        <a className="pbtn wh" href={href.startsWith(CLASSIC) ? href : CLASSIC}>
          {t('handoff.open')}
        </a>
      }
    >
      {t('handoff.body')}
    </EmptyState>
  );
}

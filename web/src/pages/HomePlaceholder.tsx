// M0 placeholder for Home. The real HomeOverview (design system) lands in milestone M1.
import { EmptyState } from '@h0/ds';
import { CLASSIC } from '@/app/handoff';
import { useT } from '@/i18n';

export function HomePlaceholder() {
  const t = useT();
  return (
    <main id="main" className="h0-page" tabIndex={-1}>
      <EmptyState
        icon="home"
        accent
        title={t('home.title')}
        actions={
          <a className="pbtn wh" href={CLASSIC}>
            {t('handoff.open')}
          </a>
        }
      >
        {t('home.body')}
      </EmptyState>
    </main>
  );
}

import { Gallery } from '@h0/ds';

/** /ds: the component gallery (all themes via the picker at the top). Used by tools/visual and ds-compare. */
export function DsPage() {
  return (
    <main id="main" tabIndex={-1}>
      <Gallery />
    </main>
  );
}

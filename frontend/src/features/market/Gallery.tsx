import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import { Icon } from '@/components/ui/Icon';
import { type GalleryImage, httpsOnly } from '@/lib/marketCatalog';

/** Screenshot grid with a keyboard-navigable lightbox (arrow keys, Esc). https images only. */
export function Gallery({ images }: { images: GalleryImage[] }) {
  const list = images
    .map((g) => ({ ...g, url: httpsOnly(g.url) }))
    .filter((g): g is GalleryImage & { url: string } => !!g.url);
  const [open, setOpen] = useState<number | null>(null);
  const cur = open === null ? null : list[open];
  const step = (d: number) => setOpen((i) => (i === null ? i : (i + d + list.length) % list.length));
  if (!list.length) return null;
  return (
    <>
      <div className="mk-gallery">
        {list.map((g, i) => (
          <button
            key={g.url}
            type="button"
            className="mk-shot"
            onClick={() => setOpen(i)}
            aria-label={`Open screenshot ${i + 1}${g.title ? `: ${g.title}` : ''}`}
          >
            <img src={g.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
            {g.title ? <small>{g.title}</small> : null}
          </button>
        ))}
      </div>
      <Dialog open={cur != null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          className="mk-lightbox"
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') step(1);
            if (e.key === 'ArrowLeft') step(-1);
          }}
        >
          <DialogTitle>{cur?.title || `Screenshot ${(open ?? 0) + 1} of ${list.length}`}</DialogTitle>
          <DialogDescription className={cur?.description ? undefined : 'sr'}>
            {cur?.description || 'Use the arrow keys for the next or previous image.'}
          </DialogDescription>
          {cur ? <img src={cur.url} alt={cur.title ?? ''} referrerPolicy="no-referrer" /> : null}
          {list.length > 1 ? (
            <div className="mk-lb-nav">
              <button
                type="button"
                className="pbtn ol"
                onClick={() => step(-1)}
                aria-label="Previous screenshot"
              >
                <Icon name="arrl" size={14} />
              </button>
              <span className="cap">
                {(open ?? 0) + 1} / {list.length}
              </span>
              <button type="button" className="pbtn ol" onClick={() => step(1)} aria-label="Next screenshot">
                <Icon name="arrr" size={14} />
              </button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

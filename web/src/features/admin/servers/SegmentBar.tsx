// One 4 px segment per server (needs you, running, stopped); above 120 servers, one per state, sized by count.
import type { Row } from '../serverFleet';
import { cn } from '../ui-shad/cn';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui-shad/tooltip';
import { BUCKET_LABEL, type Bucket, bucketOf, segments } from './fleetView';

const tone: Record<Bucket, string> = {
  running: 'bg-foreground/85',
  stopped: 'bg-muted-foreground/35',
  attention: 'bg-destructive',
};

export function SegmentBar({
  rows,
  selected,
  onOpen,
}: {
  rows: Row[];
  selected: string | null;
  onOpen: (uuid: string) => void;
}) {
  const segs = segments(rows);
  if (!segs.length) return null;
  return (
    <div className="flex h-1 w-full gap-[3px]" role="group" aria-label="Every server by state">
      {segs.map((g) =>
        g.kind === 'bucket' ? (
          <div
            key={g.bucket}
            role="img"
            aria-label={`${BUCKET_LABEL[g.bucket]}: ${g.count}`}
            className={cn('h-full rounded-full', tone[g.bucket])}
            style={{ flexGrow: g.count }}
          />
        ) : (
          <Tooltip key={g.row.s.uuid}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`${g.row.s.name}, ${BUCKET_LABEL[bucketOf(g.row)].toLowerCase()}`}
                className={cn(
                  'h-full min-w-0 flex-1 rounded-full outline-none transition-[opacity,transform] hover:scale-y-[2] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                  tone[bucketOf(g.row)],
                  selected === g.row.s.uuid &&
                    'ring-[1.5px] ring-foreground ring-offset-2 ring-offset-background',
                )}
                onClick={() => onOpen(g.row.s.uuid)}
              />
            </TooltipTrigger>
            <TooltipContent>{g.row.s.name}</TooltipContent>
          </Tooltip>
        ),
      )}
    </div>
  );
}

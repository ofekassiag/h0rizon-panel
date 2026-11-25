// "24 servers on 3 nodes. 18 are running, 4 are stopped and 2 need you." — the page's summary, where every
// phrase is a filter (aria-pressed), then the admin's saved views. Owner-picked from the Focus mockups (2026-11-23).
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Row } from '../serverFleet';
import { cn } from '../ui-shad/cn';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import type { SavedView } from './data';
import { type Bucket, EMPTY_QUERY, sentenceParts, summary, type ViewQuery } from './fleetView';
import { RollingNumber } from './RollingNumber';

export const INLINE_VIEWS = 5;

/** The state phrases in the colours of the segment bar under them: running green, stopped red, needs you amber. */
const TONE = {
  running: 'text-success decoration-success/60',
  stopped: 'text-destructive decoration-destructive/60',
  attention: 'text-warning decoration-warning/60',
} as const;

const phrase =
  'cursor-pointer rounded-sm font-semibold underline decoration-dashed decoration-1 decoration-muted-foreground/70 underline-offset-[5px] outline-none transition-colors hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring';
const on = 'decoration-solid decoration-foreground decoration-2';

export function Sentence({
  rows,
  query,
  onQuery,
  views,
  viewsAvailable,
  onApplyView,
  onManage,
}: {
  rows: Row[];
  query: ViewQuery;
  onQuery: (q: ViewQuery) => void;
  views: SavedView[];
  viewsAvailable: boolean;
  onApplyView: (v: SavedView) => void;
  /** opens Saved views (save the current filters, rename, share, delete, copy) */
  onManage?: () => void;
}) {
  const s = summary(rows);
  const [servers, nodes, running, stopped, attention] = sentenceParts(s);
  const nodeNames = [...new Set(rows.map((r) => r.s.node.name))].sort();
  const isOn = (b: Bucket) => query.bucket === b;
  const toggle = (b: Bucket) => onQuery({ ...query, bucket: isOn(b) ? null : b });
  const filtered =
    !!query.bucket || query.nodes.length > 0 || query.states.length > 0 || query.eggs.length > 0;

  const bucketBtn = (b: Bucket, p: { n: number; text: string } | undefined, extra?: string) =>
    p ? (
      <button
        type="button"
        aria-pressed={isOn(b)}
        className={cn(phrase, isOn(b) && on, extra)}
        onClick={() => toggle(b)}
      >
        <RollingNumber value={p.n} /> {p.text}
      </button>
    ) : null;

  const mine = views.filter((v) => v.mine);
  const theirs = views.filter((v) => !v.mine);
  const inline = mine.slice(0, INLINE_VIEWS);
  const more = mine.slice(INLINE_VIEWS);

  return (
    <div className="flex flex-col gap-1.5">
      <p data-testid="fleet-sentence" className="text-[15.5px] text-foreground leading-[1.75]">
        <button
          type="button"
          aria-pressed={!filtered && !query.search}
          className={cn(phrase)}
          onClick={() => onQuery({ ...EMPTY_QUERY, group: query.group, sort: query.sort })}
        >
          <RollingNumber value={servers?.n ?? 0} /> {servers?.text}
        </button>{' '}
        on{' '}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-pressed={query.nodes.length > 0}
              className={cn(phrase, query.nodes.length > 0 && on)}
            >
              <RollingNumber value={nodes?.n ?? 0} /> {nodes?.text}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Nodes</DropdownMenuLabel>
            {nodeNames.map((name) => (
              <DropdownMenuCheckboxItem
                key={name}
                checked={query.nodes.includes(name)}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(c) =>
                  onQuery({
                    ...query,
                    nodes: c ? [...query.nodes, name] : query.nodes.filter((x) => x !== name),
                  })
                }
              >
                {name}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        . {bucketBtn('running', running, TONE.running)}, {bucketBtn('stopped', stopped, TONE.stopped)} and{' '}
        {attention && attention.n > 0 ? (
          bucketBtn('attention', attention, TONE.attention)
        ) : (
          <span>{attention?.text}</span>
        )}
        .
      </p>
      {viewsAvailable && (views.length > 0 || onManage) ? (
        <p data-testid="fleet-views" className="text-[14px] text-muted-foreground leading-[1.75]">
          Views: {views.length ? null : 'none saved'}
          {inline.map((v, i) => (
            <Sep key={v.id} last={i === inline.length - 1}>
              <button
                type="button"
                className={cn(phrase, 'font-medium text-foreground/85')}
                onClick={() => onApplyView(v)}
              >
                {v.name}
              </button>
            </Sep>
          ))}
          {more.length || theirs.length ? (
            <>
              {/* each dot sits in one no-wrap span with the link after it, so a narrow line never ends on "·" (a
                  no-break space alone doesn't do it: a line may still break before an inline-block button) */}{' '}
              <span className="whitespace-nowrap">
                {inline.length ? '· ' : null}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 whitespace-nowrap hover:text-foreground"
                    >
                      more <ChevronDown className="size-3.5" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {more.map((v) => (
                      <DropdownMenuItem key={v.id} onSelect={() => onApplyView(v)}>
                        {v.name}
                      </DropdownMenuItem>
                    ))}
                    {theirs.length ? (
                      <>
                        {more.length ? <DropdownMenuSeparator /> : null}
                        <DropdownMenuLabel>Shared by admins</DropdownMenuLabel>
                        {theirs.map((v) => (
                          <DropdownMenuItem key={v.id} onSelect={() => onApplyView(v)}>
                            {v.name}
                            <span className="ml-auto text-muted-foreground text-xs">{v.owner_username}</span>
                          </DropdownMenuItem>
                        ))}
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </>
          ) : null}
          {onManage ? (
            <>
              {' '}
              <span className="whitespace-nowrap">
                ·{' '}
                <button type="button" className="hover:text-foreground" onClick={onManage}>
                  {views.length ? 'Save or manage' : 'Save the current filters'}
                </button>
              </span>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function Sep({ children, last }: { children: ReactNode; last: boolean }) {
  return (
    <>
      {children}
      {last ? null : ', '}
    </>
  );
}

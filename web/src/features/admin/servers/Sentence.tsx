import type { Row } from '../serverFleet';
import { cn } from '../ui-shad/cn';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { type Bucket, EMPTY_QUERY, sentenceParts, summary, type ViewQuery } from './fleetView';
import { RollingNumber } from './RollingNumber';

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
}: {
  rows: Row[];
  query: ViewQuery;
  onQuery: (q: ViewQuery) => void;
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
    </div>
  );
}

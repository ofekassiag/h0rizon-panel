// Admin › All servers, the side column (D-039): the Files page's layout (a main column and stacked side sections, each a
// heading row with an optional link and a card under it), built with shadcn + ReUI Frame + recharts. Sections:
// Fleet status (donut, a click filters), Needs you (one fix per problem), Memory by node (used / allocated / free bars,
// a click filters by node), Top consumers, and a Live trend sampled from each 60s node poll (memory only, reset on
// reload). Everything is inside `.h0-shad`, so the design system's CSS doesn't reach it.

import { bytes } from '@h0/core/format';
import { Menu } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { ChevronRight, MoreHorizontal } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Area, AreaChart, Cell, Label, Pie, PieChart, YAxis } from 'recharts';
import { useNodesLive } from './api';
import type { Row, useServerActions } from './serverFleet';
import { Button } from './ui/button';
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from './ui/chart';
import { cn } from './ui/cn';
import { Frame, FramePanel } from './ui/frame';

export type Bucket = 'running' | 'offline' | 'attention';
export const BUCKET_LABEL: Record<Bucket, string> = {
  running: 'Running',
  offline: 'Stopped',
  attention: 'Needs you',
};
const BUCKET_COLOR: Record<Bucket, string> = {
  running: 'var(--chart-1)',
  offline: 'var(--chart-2)',
  attention: 'var(--chart-3)',
};

/** A side section: heading row (the Files page's `.side-h`) and its card. */
function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 id={id} className="text-[15px] font-semibold tracking-tight">
          {title}
        </h3>
        {aside}
      </div>
      <Frame dense>
        <FramePanel className="p-3.5">{children}</FramePanel>
      </Frame>
    </section>
  );
}

const linkBtn =
  'inline-flex items-center gap-0.5 rounded-sm text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2';

function FleetStatus({
  counts,
  total,
  bucket,
  onPick,
  ready,
}: {
  counts: Record<Bucket, number>;
  total: number;
  bucket: Bucket | null;
  onPick: (b: Bucket | null) => void;
  ready: boolean;
}) {
  const data = (Object.keys(BUCKET_LABEL) as Bucket[]).map((b) => ({ key: b, value: counts[b] }));
  const shown = data.filter((d) => d.value);
  const slices = shown.length ? shown : [{ key: 'none' as const, value: 1 }];
  const config: ChartConfig = { value: { label: 'Servers' } };
  const running = total ? Math.round((counts.running / total) * 100) : 0;
  return (
    <Section
      id="h0-ss-status"
      title="Fleet status"
      aside={
        bucket ? (
          <button type="button" className={linkBtn} onClick={() => onPick(null)}>
            Show all
          </button>
        ) : null
      }
    >
      <div className="flex items-center gap-4">
        <ChartContainer config={config} className="aspect-square h-[124px] shrink-0" aria-hidden="true">
          <PieChart accessibilityLayer={false}>
            <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie
              data={slices}
              rootTabIndex={-1}
              dataKey="value"
              nameKey="key"
              innerRadius={40}
              outerRadius={58}
              paddingAngle={shown.length > 1 ? 3 : 0}
              cornerRadius={4}
              strokeWidth={0}
              isAnimationActive={false}
              onClick={(_, i) => {
                const k = slices[i]?.key;
                if (k && k !== 'none') onPick(bucket === k ? null : k);
              }}
              className="cursor-pointer"
            >
              {slices.map((d) => (
                <Cell
                  key={d.key}
                  fill={d.key === 'none' ? 'var(--muted)' : BUCKET_COLOR[d.key as Bucket]}
                  opacity={!bucket || bucket === d.key ? 1 : 0.28}
                />
              ))}
              <Label
                content={({ viewBox }) => {
                  const v = viewBox as { cx?: number; cy?: number };
                  if (v.cx === undefined || v.cy === undefined) return null;
                  return (
                    <text x={v.cx} y={v.cy} textAnchor="middle" dominantBaseline="middle">
                      <tspan x={v.cx} y={v.cy - 6} className="fill-foreground text-xl font-semibold">
                        {ready ? total : '—'}
                      </tspan>
                      <tspan x={v.cx} y={v.cy + 13} className="fill-muted-foreground text-[11px]">
                        servers
                      </tspan>
                    </text>
                  );
                }}
              />
            </Pie>
          </PieChart>
        </ChartContainer>
        <ul className="flex min-w-0 grow flex-col gap-0.5">
          {data.map((d) => (
            <li key={d.key}>
              <button
                type="button"
                aria-pressed={bucket === d.key}
                disabled={!ready}
                onClick={() => onPick(bucket === d.key ? null : d.key)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-accent',
                  bucket === d.key && 'bg-accent',
                )}
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: BUCKET_COLOR[d.key] }} />
                <span className="grow text-muted-foreground">{BUCKET_LABEL[d.key]}</span>
                <b className="font-medium tabular-nums">{ready ? d.value : '—'}</b>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {ready && total ? (
        <p className="mt-2.5 border-t pt-2.5 text-xs text-muted-foreground">
          {running}% of servers are running
          {counts.attention ? `, ${counts.attention} need${counts.attention === 1 ? 's' : ''} a look` : ''}.
        </p>
      ) : null}
    </Section>
  );
}

export type Fix = { why: string; label: string; on: () => void };

function NeedsYou({
  issues,
  fix,
  menu,
  onShow,
}: {
  issues: Row[];
  fix: (r: Row) => Fix;
  menu: ReturnType<typeof useServerActions>['menu'];
  onShow: () => void;
}) {
  return (
    <Section
      id="h0-sl-need-h"
      title="Needs you"
      aside={
        <button type="button" className={linkBtn} onClick={onShow}>
          Show only these
        </button>
      }
    >
      <ul className="-my-1 flex flex-col divide-y">
        {issues.slice(0, 5).map((r) => {
          const f = fix(r);
          return (
            <li key={r.s.uuid} className="flex items-center gap-2.5 py-2">
              <span
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  r.st.dot === 'error' ? 'bg-destructive' : 'bg-warning',
                )}
              />
              <span className="flex min-w-0 grow flex-col">
                <Link
                  to="/manage/servers/$id"
                  params={{ id: r.s.uuid }}
                  className="truncate text-[13px] font-medium hover:underline"
                  title={r.s.name}
                  dir="auto"
                >
                  {r.s.name}
                </Link>
                <span className="truncate text-xs text-muted-foreground" title={`${r.st.label} · ${f.why}`}>
                  {r.st.label} · {f.why}
                </span>
              </span>
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={f.on}>
                {f.label}
              </Button>
              <Menu
                trigger={
                  <button
                    type="button"
                    aria-label={`Actions for ${r.s.name}`}
                    className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                }
                items={menu(r.s)}
              />
            </li>
          );
        })}
      </ul>
      {issues.length > 5 ? (
        <button type="button" className={cn(linkBtn, 'mt-2')} onClick={onShow}>
          {issues.length - 5} more
          <ChevronRight className="size-3.5" />
        </button>
      ) : null}
    </Section>
  );
}

function MemoryByNode({
  rows,
  fNode,
  onNode,
}: {
  rows: Row[];
  fNode: string[];
  onNode: (name: string) => void;
}) {
  const nl = useNodesLive();
  const data = (nl.data ?? []).map(({ node, stats }) => {
    const mine = rows.filter((r) => r.s.node.uuid === node.uuid);
    const used = mine.reduce((t, r) => t + (r.used ?? 0), 0);
    const alloc = mine.reduce((t, r) => t + r.limit, 0);
    const total = stats?.memory.total ?? Math.max(alloc, 1);
    return {
      name: node.name,
      used,
      held: Math.max(0, alloc - used),
      total,
      alloc,
      down: !stats,
    };
  });
  return (
    <Section
      id="h0-ss-mem"
      title="Memory by node"
      aside={
        <Link to="/manage/nodes" className={linkBtn}>
          Nodes
        </Link>
      }
    >
      {nl.isPending ? (
        <div className="h-20 animate-pulse rounded-md bg-muted" />
      ) : !data.length ? (
        <p className="text-[13px] text-muted-foreground">No nodes yet.</p>
      ) : (
        <>
          <ul className="-mx-1.5 flex flex-col gap-1">
            {data.map((d) => {
              const on = fNode.includes(d.name);
              const w = (v: number) => `${(v / Math.max(d.total, 1)) * 100}%`;
              return (
                <li key={d.name}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onNode(d.name)}
                    className={cn(
                      'flex w-full flex-col gap-1.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-accent',
                      on && 'bg-accent',
                      fNode.length && !on && 'opacity-55',
                    )}
                  >
                    <span className="flex w-full items-baseline gap-2 text-xs">
                      <span className="grow truncate font-medium text-[13px]">{d.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {d.down ? 'unreachable' : `${bytes(d.alloc, 0)} / ${bytes(d.total, 0)}`}
                      </span>
                    </span>
                    <span
                      className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
                      aria-hidden="true"
                    >
                      <span className="h-full bg-[var(--chart-4)]" style={{ width: w(d.used) }} />
                      <span
                        className="h-full bg-[color-mix(in_oklab,var(--chart-4)_35%,transparent)]"
                        style={{ width: w(d.held) }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-2.5 flex gap-3 border-t pt-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-[var(--chart-4)]" />
              In use
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-[color-mix(in_oklab,var(--chart-4)_35%,transparent)]" />
              Allocated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-muted" />
              Free
            </span>
          </div>
        </>
      )}
    </Section>
  );
}

function TopConsumers({ rows, onSort }: { rows: Row[]; onSort: () => void }) {
  const top = rows
    .filter((r) => r.used !== undefined)
    .sort((x, y) => y.pct - x.pct || (y.used ?? 0) - (x.used ?? 0))
    .slice(0, 5);
  return (
    <Section
      id="h0-ss-top"
      title="Top consumers"
      aside={
        <button type="button" className={linkBtn} onClick={onSort}>
          Sort by memory
        </button>
      }
    >
      {!top.length ? (
        <p className="text-[13px] text-muted-foreground">Nothing is running right now.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {top.map((r) => (
            <li key={r.s.uuid} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <Link
                  to="/manage/servers/$id"
                  params={{ id: r.s.uuid }}
                  className="truncate font-medium hover:underline"
                  dir="auto"
                >
                  {r.s.name}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {bytes(r.used ?? 0, 0)}
                  {r.limit ? ` · ${r.pct}%` : ''}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full',
                    r.pct >= 95 ? 'bg-destructive' : r.pct >= 80 ? 'bg-warning' : 'bg-[var(--chart-4)]',
                  )}
                  style={{ width: `${r.limit ? Math.max(2, r.pct) : 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

type Sample = { t: number; mem: number; cpu: number };

/** Fleet memory and average CPU, one sample per node poll (60s). Kept in memory only: it starts again on reload. */
function LiveTrend() {
  const nl = useNodesLive();
  const [samples, setSamples] = useState<Sample[]>([]);
  const last = useRef(0);
  useEffect(() => {
    const at = nl.dataUpdatedAt;
    if (!nl.data || !at || at === last.current) return;
    last.current = at;
    const up = nl.data.filter((n) => n.stats);
    const mem = up.reduce((t, n) => t + (n.stats?.memory.used ?? 0), 0);
    const cpu = up.length ? up.reduce((t, n) => t + (n.stats?.cpu.used ?? 0), 0) / up.length : 0;
    setSamples((s) => [...s.slice(-29), { t: at, mem, cpu }]);
  }, [nl.data, nl.dataUpdatedAt]);
  const now = samples[samples.length - 1];
  const config: ChartConfig = {
    mem: { label: 'Memory', color: 'var(--chart-4)' },
    cpu: { label: 'CPU', color: 'var(--chart-1)' },
  };
  const spark = (k: 'mem' | 'cpu') => (
    <ChartContainer config={config} className="aspect-auto h-10 w-full" aria-hidden="true">
      <AreaChart
        accessibilityLayer={false}
        data={samples.length > 1 ? samples : [...samples, ...samples]}
        margin={{ top: 2, bottom: 2, left: 0, right: 0 }}
      >
        <defs>
          <linearGradient id={`h0-ss-g-${k}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={`var(--color-${k})`} stopOpacity={0.35} />
            <stop offset="100%" stopColor={`var(--color-${k})`} stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={k === 'cpu' ? [0, 100] : ['dataMin', 'dataMax']} />
        <Area
          dataKey={k}
          type="monotone"
          stroke={`var(--color-${k})`}
          strokeWidth={1.5}
          fill={`url(#h0-ss-g-${k})`}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
  return (
    <Section
      id="h0-ss-live"
      title="Live"
      aside={<span className="text-xs text-muted-foreground">every 60s, since you opened this page</span>}
    >
      {!now ? (
        <div className="h-24 animate-pulse rounded-md bg-muted" />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">Memory in use</span>
            <b className="text-base font-semibold tabular-nums">{bytes(now.mem, 1)}</b>
            {spark('mem')}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">CPU, node average</span>
            <b className="text-base font-semibold tabular-nums">{Math.round(now.cpu)}%</b>
            {spark('cpu')}
          </div>
        </div>
      )}
    </Section>
  );
}

export function ServerSide(p: {
  rows: Row[];
  ready: boolean;
  counts: Record<Bucket, number>;
  bucket: Bucket | null;
  onPick: (b: Bucket | null) => void;
  issues: Row[];
  showIssues: boolean;
  fix: (r: Row) => Fix;
  menu: ReturnType<typeof useServerActions>['menu'];
  fNode: string[];
  onNode: (name: string) => void;
  onSortMemory: () => void;
}) {
  return (
    <aside className="h0-shad h0-ss flex flex-col gap-5" aria-label="Fleet">
      <FleetStatus
        counts={p.counts}
        total={p.rows.length}
        bucket={p.bucket}
        onPick={p.onPick}
        ready={p.ready}
      />
      {p.showIssues && p.issues.length ? (
        <NeedsYou issues={p.issues} fix={p.fix} menu={p.menu} onShow={() => p.onPick('attention')} />
      ) : null}
      <MemoryByNode rows={p.rows} fNode={p.fNode} onNode={p.onNode} />
      <TopConsumers rows={p.rows} onSort={p.onSortMemory} />
      <LiveTrend />
    </aside>
  );
}

import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

/**
 * Overview area chart (owner reference, 2026-11-12): smooth monochrome areas that fade to the baseline,
 * hairline grid, dates along the bottom, a crosshair tooltip, and a table view for screen readers and exact
 * values. Colours are tokens only: the first series is `--text`, the second `--mute` (no hue: on this page
 * colour stays reserved for status).
 */
export interface AreaSeries {
  key: string;
  label: string;
  values: (number | null)[];
  /** Own value format (tooltip, table); defaults to the chart's. */
  format?: (v: number) => string;
  /** Own scale top (e.g. max player slots); otherwise the chart's shared scale. */
  max?: number;
  /** Dashed line without a filled area: a different kind of value drawn over the areas. */
  line?: boolean;
}

const PAD = { l: 8, r: 8, t: 12, b: 26 };
const TONES = ['var(--text)', 'var(--mute)'];

/** Catmull-Rom → cubic Bézier through the points (clamped so curves don't overshoot below 0). */
export function smoothPath(pts: [number, number][], floor: number): string {
  if (!pts.length) return '';
  const [x0, y0] = pts[0] as [number, number];
  let d = `M${x0.toFixed(1)},${y0.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i] as [number, number];
    const p2 = pts[i + 1] as [number, number];
    const p3 = pts[i + 2] ?? p2;
    const c1y = Math.min(floor, p1[1] + (p2[1] - (p0 as [number, number])[1]) / 6);
    const c2y = Math.min(floor, p2[1] - (p3[1] - p1[1]) / 6);
    const c1x = p1[0] + (p2[0] - (p0 as [number, number])[0]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Runs of consecutive non-null points (gaps = no data, e.g. the node was down). */
function runs(values: (number | null)[]): { i: number; v: number }[][] {
  const out: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v == null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push({ i, v });
  });
  if (cur.length) out.push(cur);
  return out;
}

export function AreaChart({
  title,
  subtitle,
  actions,
  times,
  series,
  max,
  format,
  empty = 'No data recorded in this range',
  loading = false,
  height: H = 220,
  className,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  /** Right side of the header, e.g. a range picker. */
  actions?: ReactNode;
  times: Date[];
  series: AreaSeries[];
  /** Fixed top of the scale (e.g. 100 for percent); otherwise the data maximum. */
  max?: number;
  format: (v: number) => string;
  empty?: string;
  loading?: boolean;
  /** Plot height in px. */
  height?: number;
  className?: string;
  /** A muted note under the plot. */
  footer?: ReactNode;
}) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(900);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  // a callback ref: the plot box mounts late (after the loading skeleton or the table view), and a mount-time
  // effect would miss it and leave the plot drawn at the default width, scaled up and too tall
  const ro = useRef<ResizeObserver | null>(null);
  const box = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = (w: number) => {
      const r = Math.round(w);
      if (r > 120) setW(r);
    };
    measure(el.getBoundingClientRect().width);
    ro.current = new ResizeObserver(([e]) => measure(e?.contentRect.width ?? 0));
    ro.current.observe(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);

  const n = times.length;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const shared = series
    .filter((s) => s.max == null)
    .flatMap((s) => s.values)
    .filter((v): v is number => v != null);
  const top = max ?? Math.max(1, ...shared) * 1.1;
  const x = (i: number) => PAD.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r));
  const base = H - PAD.b;
  const y = (v: number, t = top) => PAD.t + (1 - Math.min(Math.max(v, 0), t) / t) * (base - PAD.t);
  const ys = (s: AreaSeries) => (v: number) => y(v, s.max && s.max > 0 ? s.max : top);
  const fmt = (s: AreaSeries, v: number | null | undefined) => (v == null ? '—' : (s.format ?? format)(v));
  const labelCount = Math.max(2, Math.min(9, Math.floor(W / 110)));
  const fmtTime = useMemo(() => {
    const span = n > 1 ? (times[n - 1]?.getTime() ?? 0) - (times[0]?.getTime() ?? 0) : 0;
    return span > 2 * 86400_000
      ? (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }, [times, n]);
  const move = (e: React.PointerEvent) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || n < 1) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1)))));
  };
  const hv = hover != null && hover < n ? hover : null;

  return (
    <section className={`card ovc${className ? ` ${className}` : ''}`} aria-labelledby={`${id}-t`}>
      <div className="ovh">
        <div className="grow">
          <h3 id={`${id}-t`}>{title}</h3>
          {subtitle ? <p className="mute">{subtitle}</p> : null}
        </div>
        {actions}
      </div>
      <div className="ovlegend">
        {series.map((s, i) => (
          <span key={s.key}>
            <i
              className={s.line ? 'dash' : undefined}
              style={{ background: TONES[i % TONES.length] }}
              aria-hidden
            />{' '}
            {s.label}
          </span>
        ))}
        <button
          type="button"
          className="pbtn ol"
          style={{ padding: '0 8px', marginLeft: 'auto' }}
          aria-pressed={table}
          onClick={() => setTable(!table)}
        >
          {table ? 'Chart' : 'Table'}
        </button>
      </div>
      {loading ? (
        <div className="skel" style={{ height: H, borderRadius: 14 }} aria-hidden />
      ) : !all.length ? (
        <p className="mute" style={{ margin: 0, height: H, display: 'grid', placeItems: 'center' }}>
          {empty}
        </p>
      ) : table ? (
        <div style={{ maxHeight: H, overflow: 'auto' }}>
          <table className="mono" style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Time</th>
                {series.map((s) => (
                  <th key={s.key} style={{ textAlign: 'right' }}>
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((t, i) => (
                <tr key={t.getTime()}>
                  <td>{t.toLocaleString()}</td>
                  {series.map((s) => (
                    <td key={s.key} style={{ textAlign: 'right' }}>
                      {fmt(s, s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={box} style={{ position: 'relative' }}>
          <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={`${title} chart; use the Table button for values`}
            onPointerMove={move}
            onPointerLeave={() => setHover(null)}
            style={{ display: 'block', touchAction: 'pan-y' }}
          >
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.key} id={`${id}-g${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={TONES[i % TONES.length]} stopOpacity={i === 0 ? 0.55 : 0.4} />
                  <stop offset="100%" stopColor={TONES[i % TONES.length]} stopOpacity="0.02" />
                </linearGradient>
              ))}
            </defs>
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <line
                key={f}
                x1={PAD.l}
                x2={W - PAD.r}
                y1={y(f * top)}
                y2={y(f * top)}
                stroke="var(--w1)"
                strokeWidth="1"
              />
            ))}
            <text x={W - PAD.r} y={y(top) + 12} textAnchor="end" fontSize="10" fill="var(--mute)">
              {format(top)}
            </text>
            {series.map((s, i) =>
              runs(s.values).map((run) => {
                const sy = ys(s);
                const pts = run.map(({ i: k, v }) => [x(k), sy(v)] as [number, number]);
                const line = smoothPath(pts, base);
                const first = pts[0] as [number, number];
                const last = pts[pts.length - 1] as [number, number];
                const tone = s.line ? 'var(--text)' : TONES[i % TONES.length];
                return (
                  <g key={`${s.key}-${run[0]?.i}`}>
                    {s.line ? null : (
                      <path
                        d={`${line}L${last[0].toFixed(1)},${base}L${first[0].toFixed(1)},${base}Z`}
                        fill={`url(#${id}-g${i})`}
                      />
                    )}
                    {pts.length === 1 ? <circle cx={first[0]} cy={first[1]} r="2.5" fill={tone} /> : null}
                    <path
                      d={line}
                      fill="none"
                      stroke={tone}
                      strokeWidth={s.line ? 1.75 : 1.5}
                      strokeDasharray={s.line ? '4 3' : undefined}
                      strokeLinejoin="round"
                    />
                  </g>
                );
              }),
            )}
            {n > 1
              ? Array.from({ length: labelCount }, (_, k) =>
                  Math.round((k / (labelCount - 1)) * (n - 1)),
                ).map((i, k) => (
                  <text
                    key={i}
                    x={x(i)}
                    y={H - 6}
                    textAnchor={k === 0 ? 'start' : k === labelCount - 1 ? 'end' : 'middle'}
                    fontSize="11"
                    fill="var(--mute)"
                  >
                    {times[i] ? fmtTime(times[i]) : ''}
                  </text>
                ))
              : null}
            {hv != null ? (
              <g>
                <line x1={x(hv)} x2={x(hv)} y1={PAD.t} y2={base} stroke="var(--w3)" strokeWidth="1" />
                {series.map((s, i) =>
                  s.values[hv] != null ? (
                    <circle
                      key={s.key}
                      cx={x(hv)}
                      cy={ys(s)(s.values[hv] as number)}
                      r="3.5"
                      fill={s.line ? 'var(--text)' : TONES[i % TONES.length]}
                      stroke="var(--card)"
                      strokeWidth="2"
                    />
                  ) : null,
                )}
              </g>
            ) : null}
          </svg>
          {hv != null && times[hv] ? (
            <div
              className="pop"
              role="status"
              style={{
                position: 'absolute',
                top: 4,
                width: 'auto',
                [x(hv) > W / 2 ? 'right' : 'left']:
                  `${x(hv) > W / 2 ? ((W - x(hv)) / W) * 100 + 2 : (x(hv) / W) * 100 + 2}%`,
                padding: '6px 10px',
                fontSize: 12,
                pointerEvents: 'none',
              }}
            >
              <div className="mute">{times[hv].toLocaleString()}</div>
              {series.map((s) => (
                <div key={s.key}>
                  {s.label}: <b>{fmt(s, s.values[hv])}</b>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
      {footer ? <p className="mute ovfoot">{footer}</p> : null}
    </section>
  );
}

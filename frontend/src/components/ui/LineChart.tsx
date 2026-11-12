import { useEffect, useId, useMemo, useRef, useState } from 'react';

/**
 * Minimal time-series chart following the dataviz method: one y-axis, 2px lines, recessive grid,
 * dashed series for "peak"/"limit", crosshair + tooltip on hover, a legend for ≥2 series, and a
 * table view. Colors come from tokens (--series-1/2, --mute for the limit); text uses text tokens.
 */
export interface Series {
  key: string;
  label: string;
  color: string; // CSS var, e.g. 'var(--series-1)'
  dashed?: boolean;
  values: (number | null)[];
}

/** Fallback drawing width; the chart draws at its real pixel width so text stays 10 px on phones. */
const W0 = 640;
const H = 180;
const PAD = { l: 52, r: 12, t: 10, b: 24 };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export function LineChart({
  title,
  times,
  series,
  limit,
  format,
  hover,
  onHover,
  empty = 'No data recorded in this range',
}: {
  title: string;
  times: Date[];
  series: Series[];
  /** Constant or per-point limit line (drawn dashed, muted, labelled). */
  limit?: (number | null)[] | null;
  format: (v: number) => string;
  /** Shared hover index across charts on the page. */
  hover: number | null;
  onHover: (i: number | null) => void;
  empty?: string;
}) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [table, setTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(W0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach when the chart box re-mounts after the table view
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e?.contentRect.width ?? 0);
      if (w > 120) setW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);
  const n = times.length;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const lim = limit?.filter((v): v is number => v != null && v > 0) ?? [];
  // stretch to the limit once usage reaches 40% of it (Calagopus behaviour)
  const dataMax = Math.max(0, ...all);
  const limMax = lim.length ? Math.max(...lim) : 0;
  const yMax = niceMax(
    limMax && dataMax >= limMax * 0.4 ? Math.max(dataMax, limMax) : dataMax || limMax || 1,
  );
  const x = (i: number) => PAD.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - Math.min(v, yMax) / yMax) * (H - PAD.t - PAD.b);
  const path = (vals: (number | null)[]) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const ticks = [0, 0.5, 1].map((f) => f * yMax);
  const timeFmt = useMemo(() => {
    const span = n > 1 ? (times[n - 1]?.getTime() ?? 0) - (times[0]?.getTime() ?? 0) : 0;
    return span > 2 * 86400_000
      ? (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }, [times, n]);
  const move = (e: React.PointerEvent) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || n < 1) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    onHover(Math.max(0, Math.min(n - 1, i)));
  };
  const hv = hover != null && hover < n ? hover : null;

  return (
    <section className="card" aria-labelledby={`${id}-t`}>
      <div className="hdr" style={{ margin: '0 0 6px' }}>
        <h3 id={`${id}-t`} className="grow" style={{ margin: 0 }}>
          {title}
        </h3>
        {series.length > 1 || limit ? (
          <span className="cap" style={{ display: 'inline-flex', gap: 12 }} aria-hidden>
            {series.map((s) => (
              <span key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <svg width="16" height="8" aria-hidden>
                  <line
                    x1="0"
                    y1="4"
                    x2="16"
                    y2="4"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeDasharray={s.dashed ? '4 3' : undefined}
                  />
                </svg>
                {s.label}
              </span>
            ))}
            {limit ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <svg width="16" height="8" aria-hidden>
                  <line
                    x1="0"
                    y1="4"
                    x2="16"
                    y2="4"
                    stroke="var(--mute)"
                    strokeWidth="1.5"
                    strokeDasharray="2 3"
                  />
                </svg>
                Limit
              </span>
            ) : null}
          </span>
        ) : null}
        <button
          type="button"
          className="pbtn ol"
          style={{ padding: '0 8px' }}
          aria-pressed={table}
          onClick={() => setTable(!table)}
        >
          {table ? 'Chart' : 'Table'}
        </button>
      </div>
      {!all.length ? (
        <p className="mute" style={{ margin: '24px 0', textAlign: 'center' }}>
          {empty}
        </p>
      ) : table ? (
        <div style={{ maxHeight: 220, overflow: 'auto' }}>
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
                      {s.values[i] == null ? '—' : format(s.values[i] as number)}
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
            onPointerLeave={() => onHover(null)}
            style={{ display: 'block', touchAction: 'pan-y' }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
                <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--mute)">
                  {format(t)}
                </text>
              </g>
            ))}
            {n > 1
              ? [0, Math.floor((n - 1) / 2), n - 1].map((i) => (
                  <text
                    key={i}
                    x={x(i)}
                    y={H - 6}
                    textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
                    fontSize="10"
                    fill="var(--mute)"
                  >
                    {times[i] ? timeFmt(times[i]) : ''}
                  </text>
                ))
              : null}
            {limit ? (
              <path
                d={path(limit)}
                fill="none"
                stroke="var(--mute)"
                strokeWidth="1.5"
                strokeDasharray="2 3"
              />
            ) : null}
            {series.map((s) => (
              <path
                key={s.key}
                d={path(s.values)}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dashed ? '4 3' : undefined}
              />
            ))}
            {hv != null ? (
              <g>
                <line x1={x(hv)} x2={x(hv)} y1={PAD.t} y2={H - PAD.b} stroke="var(--mute)" strokeWidth="1" />
                {series.map((s) =>
                  s.values[hv] != null ? (
                    <circle
                      key={s.key}
                      cx={x(hv)}
                      cy={y(s.values[hv] as number)}
                      r="4"
                      fill={s.color}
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
                  {s.label}: <b>{s.values[hv] == null ? '—' : format(s.values[hv] as number)}</b>
                </div>
              ))}
              {limit?.[hv] ? <div className="mute">Limit: {format(limit[hv] as number)}</div> : null}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

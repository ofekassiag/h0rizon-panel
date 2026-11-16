// The design system's chart and pixel-art helpers (design-system/components/bundle.js, `MinecraftPanel`) as React
// components. Same geometry, same markup and classes, so bundle.css styles them exactly like the previews. Colours come
// only from bundle.css classes (c1..c5 slots), never from here, except the pixel art, which the DS draws in fixed
// colours too.
import { type ReactNode, useId, useRef, useState } from 'react';

/** Seeded noise, as the DS uses so previews look the same every load. */
export function rng(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Index runs without nulls (a null breaks the path). */
function segs(vals: (number | null)[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  vals.forEach((v, i) => {
    if (v == null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(i);
  });
  if (cur.length) out.push(cur);
  return out;
}

function curve(pts: [number, number][]): string {
  const [first] = pts;
  if (!first) return '';
  let d = `M${first[0].toFixed(1)},${first[1].toFixed(1)}`;
  let prev = first;
  for (const p of pts.slice(1)) {
    const cx = ((prev[0] + p[0]) / 2).toFixed(1);
    d += ` C${cx},${prev[1].toFixed(1)} ${cx},${p[1].toFixed(1)} ${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    prev = p;
  }
  return d;
}

const cleanId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

/** Sparkline for stat tiles (decorative). */
export function Spark({ values, max, c = 1 }: { values: number[]; max?: number; c?: number }) {
  const id = `sp${cleanId(useId())}`;
  const W = 200;
  const H = 40;
  const n = values.length;
  if (n < 2) return null;
  const m = max || Math.max(...values, 0.0001) * 1.15;
  const pts = values.map((v, i): [number, number] => [(i * W) / (n - 1), H - 2 - (v / m) * (H - 4)]);
  const d = curve(pts);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient className={`c${c}`} id={id} x1="0" y1="0" x2="0" y2="1">
          <stop className="s0" offset="0" stopOpacity=".45" />
          <stop className="s0" offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${W},${H} L0,${H} Z`} fill={`url(#${id})`} />
      <path className={`ln c${c}`} vectorEffect="non-scaling-stroke" d={d} />
    </svg>
  );
}

export interface Series {
  name: string;
  values: (number | null)[];
  kind?: 'area' | 'line' | 'dash';
  fill?: number;
  max?: number;
  fmt?: (v: number) => string;
  /** chart colour slot 1-5; default = position */
  c?: number;
}

/** Time series: areas, lines and a dashed series on its own scale, gaps as an "Offline" band, hover tooltip. */
export function TimeSeries(o: {
  series: Series[];
  height?: number;
  labels?: string[];
  times?: string[];
  rightAxis?: [string, string];
  gapLabel?: string;
  label?: string;
  pin?: number;
  /** Shared hover (charts stacked on one time axis move one line together): controlled when onHover is given. */
  hover?: number | null;
  onHover?: (i: number | null) => void;
  /** false = no tooltip of its own (a strip under a chart whose tooltip lists it via tipRows) */
  tip?: boolean;
  /** extra tooltip rows for the hovered slice (the strips' values) */
  tipRows?: (i: number) => ReactNode;
  /** series names drawn faint (another measure is highlighted) */
  dim?: readonly string[];
  /** a strip without its own axis labels: no top or bottom margin */
  compact?: boolean;
}) {
  const id = `ts${cleanId(useId())}`;
  const box = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState<number | null>(o.pin ?? null);
  const hover = o.onHover ? (o.hover ?? null) : own;
  const setHover = o.onHover ?? setOwn;
  const W = 1000;
  const H = o.height || 220;
  const T = o.compact ? 3 : 10;
  const B = o.compact ? 3 : 26;
  const R = o.rightAxis ? 34 : 0;
  const first = o.series[0];
  const n = first?.values.length ?? 0;
  if (!first || n < 2) return null;
  const x = (i: number) => i * ((W - R) / (n - 1));
  const yOf = (s: Series, v: number) => T + (1 - v / (s.max || 100)) * (H - T - B);
  const grid: ReactNode[] = [];
  for (let k = 0; k <= 4; k++) {
    const gy = T + k * ((H - T - B) / 4);
    grid.push(<line key={k} className="gl" x1="0" x2={W} y1={gy} y2={gy} />);
  }
  const off = segs(first.values.map((v) => (v == null ? 1 : null))).map((s) => {
    const a = s[0] ?? 0;
    const z = s[s.length - 1] ?? a;
    const x0 = x(Math.max(0, a - 1));
    const x1 = x(Math.min(n - 1, z + 1));
    return (
      <g key={a}>
        <rect className="off" x={x0} y={T} width={x1 - x0} height={H - T - B} fill={`url(#${id}h)`} />
        <text className="ax offl" x={(x0 + x1) / 2} y={T + 14} textAnchor="middle">
          {o.gapLabel || 'Offline'}
        </text>
      </g>
    );
  });
  const paths = o.series.flatMap((s, si) => {
    const cc = ` c${s.c || si + 1}${o.dim?.includes(s.name) ? ' dim' : ''}`;
    return segs(s.values).map((seg) => {
      const pts = seg.map((i): [number, number] => [x(i), yOf(s, s.values[i] as number)]);
      const d = curve(pts);
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: series and run positions are fixed for a render
        <g key={`${si}-${seg[0]}`}>
          {s.kind === 'area' ? (
            <path
              d={`${d} L${pts[pts.length - 1]?.[0] ?? 0},${H - B} L${pts[0]?.[0] ?? 0},${H - B} Z`}
              fill={`url(#${id}g${si})`}
              className={o.dim?.includes(s.name) ? 'dim' : undefined}
            />
          ) : null}
          <path
            className={(s.kind === 'dash' ? 'ln dash' : 'ln') + cc}
            vectorEffect="non-scaling-stroke"
            d={d}
          />
        </g>
      );
    });
  });
  const cw = box.current?.clientWidth ?? 0;
  const chh = box.current?.clientHeight ?? H;
  const px = hover == null ? 0 : (x(hover) / W) * cw;
  let tipLeft = px + 12;
  const tipW = 180;
  if (px + 12 + tipW > cw) tipLeft = Math.max(px - tipW - 12, 0);
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: hover readout of a decorative chart; the svg has its own label */}
      <div
        className="ch"
        style={{ height: H }}
        ref={box}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - r.left) / r.width) * (n - 1)));
        }}
        onMouseLeave={() => setHover(o.pin ?? null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={o.label || 'Chart'}>
          <defs>
            {o.series.map((s, i) => (
              <linearGradient
                key={s.name}
                className={`c${s.c || i + 1}`}
                id={`${id}g${i}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop className="s0" offset="0" stopOpacity={s.fill === 1 ? '.5' : '.28'} />
                <stop className="s0" offset="1" stopOpacity="0" />
              </linearGradient>
            ))}
            <pattern
              id={`${id}h`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line className="hatch" x1="0" y1="0" x2="0" y2="8" />
            </pattern>
          </defs>
          {grid}
          {off}
          {paths}
          <line
            className="xh"
            x1={hover == null ? 0 : x(hover)}
            x2={hover == null ? 0 : x(hover)}
            y1={T}
            y2={H - B}
            vectorEffect="non-scaling-stroke"
            style={hover == null ? { display: 'none' } : undefined}
          />
        </svg>
        {o.rightAxis ? (
          <div className="ch-r">
            <span>{o.rightAxis[0]}</span>
            <span>{o.rightAxis[1]}</span>
          </div>
        ) : null}
        <div
          className="ch-tip"
          role="status"
          hidden={hover == null || o.tip === false}
          style={{ left: tipLeft }}
        >
          {hover == null || o.tip === false ? null : (
            <>
              <small>{o.times?.[hover] ?? ''}</small>
              {first.values[hover] == null ? (
                <div className="mute">Server offline</div>
              ) : (
                o.series.map((s, si) => {
                  const v = s.values[hover];
                  return (
                    <div key={s.name}>
                      <i className={`k c${s.c || si + 1}${s.kind === 'dash' ? ' kd' : ''}`} />
                      {s.name}
                      <b>{v == null ? 'No data' : s.fmt ? s.fmt(v) : Math.round(v)}</b>
                    </div>
                  );
                })
              )}
              {o.tipRows?.(hover)}
            </>
          )}
        </div>
        <div className="ch-dots">
          {hover == null
            ? null
            : o.series.map((s, si) => {
                const v = s.values[hover];
                if (v == null) return null;
                return (
                  <i
                    key={s.name}
                    className={`c${s.c || si + 1}`}
                    style={{ left: px, top: (yOf(s, v) / H) * chh }}
                  />
                );
              })}
        </div>
      </div>
      {o.labels?.length ? (
        <div className="ch-x">
          {o.labels.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed axis labels
            <span key={i}>{l}</span>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** Vertical bars with value labels; hi = index drawn in full ink. */
export function Bars(p: {
  values: number[];
  labels: string[];
  max?: number;
  c?: number;
  hi?: number;
  label?: string;
  fmt?: (v: number) => string;
}) {
  const max = p.max || Math.max(...p.values, 0.0001) * 1.1;
  return (
    <div className={`bars c${p.c || 1}`} role="img" aria-label={p.label || 'Bar chart'}>
      {p.values.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one bar per fixed slot
        <div key={i} className={`bc${i === p.hi ? ' hi' : ''}`}>
          <span className="bv">{p.fmt ? p.fmt(v) : v}</span>
          <i style={{ height: `${((v / max) * 100).toFixed(1)}%` }} />
          <span className="bl">{p.labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** Radial usage ring with the value in the middle. */
export function Ring(p: { value: number; max: number; label: string; sub?: string; slot?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const f = Math.min(p.value / p.max, 1);
  return (
    <div className={`ring c${p.slot || 1}`}>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${p.label} ${Math.round(f * 100)} %`}>
        <circle className="rt" cx="50" cy="50" r={r} />
        <circle
          className="rf"
          cx="50"
          cy="50"
          r={r}
          strokeDasharray={`${(c * f).toFixed(1)} ${c.toFixed(1)}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div>
        <b>{Math.round(f * 100)} %</b>
        <small>{p.sub ?? ''}</small>
      </div>
    </div>
  );
}

/** Heatmap: rows x cols of 0..1, ink strength in 5 steps. */
export function Heat(p: {
  rows: number[][];
  rowLabels: string[];
  colLabels: string[];
  c?: number;
  label?: string;
}) {
  return (
    <div
      className={`heat c${p.c || 1}`}
      role="img"
      aria-label={p.label || 'Heatmap'}
      style={{ gridTemplateColumns: `auto repeat(${p.rows[0]?.length ?? 1},1fr)` }}
    >
      {p.rows.flatMap((r, ri) => [
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed grid rows
        <span key={`l${ri}`} className="hml">
          {p.rowLabels[ri]}
        </span>,
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed grid cells
        ...r.map((v, ci) => <i key={`${ri}-${ci}`} className={`h${Math.min(4, Math.floor(v * 5))}`} />),
      ])}
      <span />
      {p.colLabels.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed axis labels
        <span key={i} className="hc">
          {l}
        </span>
      ))}
    </div>
  );
}

export type UptimeState = 'up' | 'part' | 'down' | null;
const UP_WORDS = { up: 'Online', part: 'Restarted', down: 'Offline' } as const;

/** Uptime strip: one segment per period. */
export function UptimeStrip(p: {
  states: UptimeState[];
  small?: boolean;
  label?: string;
  titles?: string[];
}) {
  return (
    <div className={`up${p.small ? ' sm' : ''}`} role="img" aria-label={p.label || 'Uptime'}>
      {p.states.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one segment per period
        <i key={i} className={s || 'nd'} title={`${p.titles?.[i] ?? ''} ${s ? UP_WORDS[s] : 'No data'}`} />
      ))}
    </div>
  );
}

const SKIN = ['#c69c6d', '#a87b56', '#8d5524', '#e0ac69', '#f1c27d'];
const HAIR = ['#3b2414', '#6a4b2b', '#1e1b18', '#c8a165', '#a33', '#444'];
const EYE = ['#3b6fd8', '#4a8a3a', '#5a3b1b', '#222'];

/** 8x8 pixel player head, deterministic from the name (the DS's stand-in for real skins). */
export function Head({ name, size = 24 }: { name: string; size?: number }) {
  let seed = 7;
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const r = rng((seed % 2147483646) + 1);
  const sk = SKIN[Math.floor(r() * SKIN.length)];
  const hr = HAIR[Math.floor(r() * HAIR.length)];
  const ey = EYE[Math.floor(r() * EYE.length)];
  const px: ReactNode[] = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      let c = sk;
      if (y < 2 || (y === 2 && (x === 0 || x === 7))) c = hr;
      if (y === 4 && (x === 1 || x === 6)) c = '#fff';
      if (y === 4 && (x === 2 || x === 5)) c = ey;
      if (y === 6 && x > 2 && x < 5) c = '#6b3a2a';
      if (r() < 0.08 && y > 1) c = hr;
      px.push(<rect key={y * 8 + x} x={x} y={y} width="1.02" height="1.02" fill={c} />);
    }
  return (
    <svg
      className="head"
      width={size}
      height={size}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {px}
    </svg>
  );
}

/** 8x8 pixel grass block: the stand-in server icon when the server has no server-icon.png. */
export function Block({ size = 24 }: { size?: number }) {
  const r = rng(42);
  const G = ['#5fa83a', '#4e9a2f', '#6cb847'];
  const D = ['#8a5a36', '#7a4e2e', '#94643f', '#6e4628'];
  const px: ReactNode[] = [];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const top = y < 2 || (y === 2 && r() < 0.5);
      const c = top ? G[Math.floor(r() * G.length)] : D[Math.floor(r() * D.length)];
      px.push(<rect key={y * 8 + x} x={x} y={y} width="1.02" height="1.02" fill={c} />);
    }
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      {px}
    </svg>
  );
}

/** Health band words and classes (design system HealthScore): 0–39 Poor, 40–69 Fair, 70–89 Good, 90–100 Excellent. */
export function healthBand(score: number): { word: string; cls: 'bd' | 'wn' | 'ok' } {
  if (score < 40) return { word: 'Poor', cls: 'bd' };
  if (score < 70) return { word: 'Fair', cls: 'wn' };
  if (score < 90) return { word: 'Good', cls: 'ok' };
  return { word: 'Excellent', cls: 'ok' };
}

/** HealthScore gauge (`.hg`): a 270° ticked arc from bad through warn to ok, a marker at the score, number + band. */
export function HealthGauge({ score, size = 92 }: { score: number; size?: number }) {
  const id = `hgs${cleanId(useId())}`;
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const band = healthBand(s);
  const at = (pts: number, r: number): [number, number] => {
    const a = ((135 + 270 * (pts / 100)) * Math.PI) / 180;
    return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  };
  const ticks: ReactNode[] = [];
  for (let p = 0; p <= 100; p += 5) {
    const long = p % 25 === 0;
    const [x1, y1] = at(p, long ? 74 : 76);
    const [x2, y2] = at(p, long ? 82 : 84);
    ticks.push(<line key={p} x1={x1.toFixed(1)} y1={y1.toFixed(1)} x2={x2.toFixed(1)} y2={y2.toFixed(1)} />);
  }
  const [mx, my] = at(s, 80);
  return (
    <span
      className="hg"
      style={{ ['--s' as string]: `${size}px` }}
      role="img"
      aria-label={`Health score ${s} of 100, ${band.word}`}
    >
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="180" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--bad)' }} />
            <stop offset=".5" style={{ stopColor: 'var(--warn)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ok)' }} />
          </linearGradient>
        </defs>
        <path
          d="M43.4,156.6 A80,80 0 1 1 156.6,156.6"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="16"
          strokeLinecap="round"
        />
        <g className="hg-t">{ticks}</g>
        <circle className="hg-m" cx={mx.toFixed(1)} cy={my.toFixed(1)} r="12" />
      </svg>
      <span className="hg-c">
        <b>{s}</b>
        <em className={band.cls}>{band.word}</em>
      </span>
    </span>
  );
}

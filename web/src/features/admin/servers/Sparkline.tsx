/** A line with a soft fill under it, newest on the right; scales to `max` or the highest value. */
export function Sparkline({ values, max, label }: { values: number[]; max?: number; label: string }) {
  const w = 160;
  const h = 30;
  if (values.length < 2)
    return (
      <span
        role="img"
        aria-label={`${label}: collecting`}
        className="block h-[30px] text-[11px] text-muted-foreground leading-[30px]"
      >
        collecting…
      </span>
    );
  const top = Math.max(max ?? 0, ...values, 1);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / top) * (h - 6)).toFixed(1)}`);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="block h-[30px] w-full text-foreground/80"
    >
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} className="fill-current opacity-[.12]" />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Tiny live trend line (decorative: the number next to it carries the value, so it's aria-hidden).
 * `max` is the scale top (e.g. the server's limit), so the line and the bar below agree.
 */
export function Sparkline({
  values,
  max,
  width = 120,
  height = 22,
}: {
  values: number[];
  max: number;
  width?: number;
  height?: number;
}) {
  if (values.length < 2 || !(max > 0)) return null;
  const step = width / (values.length - 1);
  const pts = values
    .map(
      (v, i) =>
        `${(i * step).toFixed(1)},${(height - 1 - (Math.min(v, max) / max) * (height - 2)).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      style={{ display: 'block', marginTop: 4 }}
    >
      <polyline
        points={pts}
        fill="none"
        stroke="var(--series-1)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

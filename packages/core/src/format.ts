const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];

export function bytes(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—';
  let i = 0;
  let v = n;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : digits)} ${UNITS[i]}`;
}

/** Calagopus limits are in MiB; 0 means unlimited. */
export function mib(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n === 0) return 'Unlimited';
  return bytes(n * 1024 * 1024, n % 1024 === 0 ? 0 : 1);
}

export function percent(v: number, of: number): number {
  const p = (v / of) * 100;
  // a missing value (undefined → NaN) or a zero/negative limit draws an empty bar, never "NaN%"
  if (!(of > 0) || !Number.isFinite(p)) return 0;
  return Math.max(0, Math.min(100, p));
}

export function uptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

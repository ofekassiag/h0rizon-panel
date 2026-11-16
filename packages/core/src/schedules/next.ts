/**
 * Next time a Calagopus cron trigger fires, for "Coming up" lists. Calagopus cron has six fields
 * (`sec min hour day-of-month month day-of-week`, ScheduleTrigger example `* * * * * *` [Verified: openapi 1.2.9]);
 * five-field expressions are read as minute-first. Supports `*`, numbers, lists, ranges and `/step`; names and the
 * `L`/`W`/`#` extras return null (shown as "custom"). Seconds are ignored (minute precision is enough for a list).
 */
function field(expr: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of expr.split(',')) {
    const m = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const lo = m[1] === '*' ? min : Number(m[2]);
    const hi = m[1] === '*' ? max : m[3] != null ? Number(m[3]) : m[4] != null ? max : lo;
    const step = m[4] != null ? Number(m[4]) : 1;
    if (lo < min || hi > max || lo > hi || step < 1) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

export function nextCronRun(expr: string, from = new Date(), horizonDays = 8): Date | null {
  const f = expr.trim().split(/\s+/);
  const six = f.length === 6 ? f.slice(1) : f.length === 5 ? f : null;
  if (!six) return null;
  const [mi, ho, dm, mo, dw] = six as [string, string, string, string, string];
  const minutes = field(mi, 0, 59);
  const hours = field(ho, 0, 23);
  const doms = field(dm, 1, 31);
  const months = field(mo, 1, 12);
  const dows = field(dw.replace(/\b7\b/g, '0'), 0, 6);
  if (!minutes || !hours || !doms || !months || !dows) return null;
  const domAny = dm === '*' || dm === '?';
  const dowAny = dw === '*' || dw === '?';
  const t = new Date(from.getTime());
  t.setSeconds(0, 0);
  t.setMinutes(t.getMinutes() + 1);
  const end = from.getTime() + horizonDays * 86_400_000;
  while (t.getTime() <= end) {
    const dayOk =
      domAny && dowAny
        ? true
        : domAny
          ? dows.has(t.getDay())
          : dowAny
            ? doms.has(t.getDate())
            : doms.has(t.getDate()) || dows.has(t.getDay());
    if (!months.has(t.getMonth() + 1) || !dayOk) {
      t.setDate(t.getDate() + 1);
      t.setHours(0, 0, 0, 0);
      continue;
    }
    if (!hours.has(t.getHours())) {
      t.setHours(t.getHours() + 1, 0, 0, 0);
      continue;
    }
    if (minutes.has(t.getMinutes())) return new Date(t.getTime());
    t.setMinutes(t.getMinutes() + 1);
  }
  return null;
}

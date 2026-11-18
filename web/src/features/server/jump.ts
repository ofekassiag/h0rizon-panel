// HealthScoreDialog "See when" (design system README: "the usage chart at the dips"): the dialog asks the Overview's
// usage chart to open its last 24 hours with the hover line on the worst moment of a measure, or at a time.
export const USAGE_JUMP = 'h0:usage-jump';

export interface UsageJump {
  /** the measure to show and look in: memory or CPU */
  key?: 'mem' | 'cpu';
  /** a moment to point at (ms), e.g. the lowest health score */
  at?: number;
}

export function jumpToUsage(j: UsageJump) {
  window.dispatchEvent(new CustomEvent(USAGE_JUMP, { detail: j }));
}

/** The slice to point at: the one holding `at`, else the highest value of the measure; null when there's nothing. */
export function dipIndex(starts: readonly number[], values: readonly (number | null)[] | null, at?: number) {
  if (!starts.length) return null;
  if (at != null) {
    let k = 0;
    for (let i = 0; i < starts.length; i++) if ((starts[i] ?? 0) <= at) k = i;
    return k;
  }
  if (!values?.length) return null;
  let best: number | null = null;
  values.forEach((v, i) => {
    if (v != null && v > 0 && (best == null || v > (values[best] ?? 0))) best = i;
  });
  return best;
}

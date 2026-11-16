// Per-player statistics from `<world>/stats/<uuid>.json` (vanilla, all versions since 1.13: `stats` →
// `minecraft:custom` → `minecraft:play_time`, `play_one_minute` before 1.17; ticks, 20 per second). Read-only.
export interface PlayerStats {
  /** seconds played */
  played: number;
  deaths: number | null;
  /** seconds since the last death */
  sinceDeath: number | null;
}

export function parseStats(text: string | null): PlayerStats | null {
  if (!text) return null;
  try {
    const j = JSON.parse(text) as { stats?: Record<string, Record<string, number>> };
    const c = j.stats?.['minecraft:custom'] ?? {};
    const ticks = c['minecraft:play_time'] ?? c['minecraft:play_one_minute'];
    if (typeof ticks !== 'number') return null;
    const d = c['minecraft:deaths'];
    const sd = c['minecraft:time_since_death'];
    return {
      played: Math.round(ticks / 20),
      deaths: typeof d === 'number' ? d : null,
      sinceDeath: typeof sd === 'number' ? Math.round(sd / 20) : null,
    };
  } catch {
    return null;
  }
}

/** "312 h", "41 h", "3 m" (the Players table's Played column). */
export function playedText(seconds: number | null | undefined): string {
  if (seconds == null) return '—';
  if (seconds < 3600) return `${Math.max(0, Math.round(seconds / 60))} m`;
  return `${Math.round(seconds / 3600)} h`;
}

/** Signal bars for a ping (Players README): ok 3–4 bars under 80 ms, warn 2, bad 1. */
export function pingBars(ms: number): { tone: 'ok' | 'warn' | 'bad'; bars: number } {
  if (ms < 40) return { tone: 'ok', bars: 4 };
  if (ms < 80) return { tone: 'ok', bars: 3 };
  if (ms < 200) return { tone: 'warn', bars: 2 };
  return { tone: 'bad', bars: 1 };
}

/** Names from an imported list: a whitelist/ops JSON array or one name per line / comma. Invalid names dropped. */
export function namesFromImport(text: string): string[] {
  const t = text.trim();
  let names: string[] = [];
  if (t.startsWith('[')) {
    try {
      names = (JSON.parse(t) as unknown[]).map((x) =>
        typeof x === 'string'
          ? x
          : x && typeof x === 'object' && 'name' in x
            ? String((x as { name: unknown }).name)
            : '',
      );
    } catch {
      names = [];
    }
  } else names = t.split(/[\s,;]+/);
  return [...new Set(names.map((n) => n.trim()).filter((n) => /^[A-Za-z0-9_]{3,16}$/.test(n)))];
}

/**
 * mclo.gs log sharing (https://api.mclo.gs, checked 2026-11-12). The browser posts directly: the API answers
 * `Access-Control-Allow-Origin: *`, and the panel CSP allows `connect-src https://api.mclo.gs` (owner approved
 * 2026-11-12). The body is form-encoded so the request needs no CORS preflight (JSON would).
 * Limits: 10 MiB and 25,000 lines; we keep the newest lines. Logs are public to anyone with the link and expire.
 * No delete from the browser: `DELETE /1/log/{id}` needs an Authorization header, and the API's CORS preflight
 * answers without Access-Control-Allow-* (checked 2026-11-12), so the browser would block it.
 */
export const MCLOGS_API = 'https://api.mclo.gs/1';
export const MAX_LINES = 25_000;
export const MAX_BYTES = 10 * 1024 * 1024;

export interface PastedLog {
  id: string;
  url: string;
  raw: string;
  lines?: number;
  errors?: number;
  expires?: number;
}

export interface Problem {
  message: string;
  counter: number;
  line?: number;
  solutions: string[];
}
export interface Insights {
  title?: string;
  problems: Problem[];
  information: { label: string; value: string }[];
}

/** Newest lines that fit both limits (a log tail is what helps). */
export function fitLog(text: string): { text: string; dropped: number } {
  let lines = text.replace(/\n$/, '').split('\n');
  let dropped = 0;
  if (lines.length > MAX_LINES) {
    dropped = lines.length - MAX_LINES;
    lines = lines.slice(-MAX_LINES);
  }
  const enc = new TextEncoder();
  let size = enc.encode(lines.join('\n')).length;
  while (size > MAX_BYTES && lines.length) {
    size -= enc.encode(lines[0] ?? '').length + 1;
    lines.shift();
    dropped++;
  }
  return { text: `${lines.join('\n')}\n`, dropped };
}

async function json(r: Response): Promise<Record<string, unknown>> {
  try {
    return (await r.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function pasteLog(content: string): Promise<PastedLog> {
  const body = new URLSearchParams({ content });
  const r = await fetch(`${MCLOGS_API}/log`, { method: 'POST', body, credentials: 'omit' });
  const d = await json(r);
  if (!r.ok || d.success !== true || typeof d.id !== 'string' || typeof d.url !== 'string')
    throw new Error(
      typeof d.error === 'string'
        ? `mclo.gs: ${d.error}`
        : r.status === 429
          ? 'mclo.gs is rate limiting uploads. Try again in a minute.'
          : `mclo.gs answered ${r.status}`,
    );
  return {
    id: d.id,
    url: d.url,
    raw: typeof d.raw === 'string' ? d.raw : `${MCLOGS_API}/raw/${d.id}`,
    lines: typeof d.lines === 'number' ? d.lines : undefined,
    errors: typeof d.errors === 'number' ? d.errors : undefined,
    expires: typeof d.expires === 'number' ? d.expires : undefined,
  };
}

type RawProblem = {
  message?: string;
  counter?: number;
  entry?: { lines?: { number?: number }[] };
  solutions?: { message?: string }[];
};

/** mclo.gs's automatic analysis (known crashes, plugin errors, version info) for a pasted log. */
export async function logInsights(id: string): Promise<Insights> {
  const r = await fetch(`${MCLOGS_API}/log/${encodeURIComponent(id)}?insights`, { credentials: 'omit' });
  const d = await json(r);
  const content = d.content as
    | { insights?: { problems?: RawProblem[]; information?: unknown[] } }
    | undefined;
  const ins = content?.insights;
  if (!r.ok || d.success !== true || !ins) throw new Error(`mclo.gs analysis unavailable (${r.status})`);
  return {
    problems: (ins.problems ?? []).map((p) => ({
      message: String(p.message ?? ''),
      counter: Number(p.counter ?? 1),
      line: p.entry?.lines?.[0]?.number,
      solutions: (p.solutions ?? []).map((s) => String(s.message ?? '')).filter(Boolean),
    })),
    information: ((ins.information ?? []) as { label?: string; value?: unknown }[])
      .filter((i) => i.label)
      .map((i) => ({ label: String(i.label), value: String(i.value ?? '') })),
  };
}

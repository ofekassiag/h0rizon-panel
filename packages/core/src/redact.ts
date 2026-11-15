import { create } from 'zustand';

/**
 * "Redact addresses" privacy mode (stock lib/network/redact.ts + plugins/privacy @550027d): hides IP literals
 * when streaming or screen-sharing. Hostnames are left alone (only IP literals are masked), loopback/unspecified
 * stay visible, ports are kept. The preference is per browser (localStorage, best-effort).
 */
const KEY = 'h0:redact-addresses';
const MASK = '*';
const ALWAYS_VISIBLE = new Set(['::', '::1', '127.0.0.1', '0.0.0.0', 'localhost']);

export function isIPv4(v: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  return !!m && m.slice(1).every((o) => Number(o) <= 255 && (o === '0' || !o.startsWith('0')));
}
export function isIPv6(v: string): boolean {
  if (!v.includes(':') || !/^[0-9a-f:.]+$/i.test(v)) return false;
  try {
    return new URL(`http://[${v}]/`).hostname.length > 2;
  } catch {
    return false;
  }
}
const visible = (a: string) => {
  const s = a
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  return ALWAYS_VISIBLE.has(mapped?.[1] ?? s);
};

/** Masks an `ip`, `ip:port` or `[v6]:port` value; hostnames pass through. */
export function maskAddress(value: string | null | undefined): string {
  if (!value) return '';
  const br = /^(\[[^\]]+\])(:\d+)?$/.exec(value);
  const ported = !br && !isIPv6(value) ? /^(.+?)(:\d+)$/.exec(value) : null;
  const host = br?.[1] ?? ported?.[1] ?? value;
  const port = br?.[2] ?? ported?.[2] ?? '';
  const bare = host.replace(/^\[|\]$/g, '');
  if ((!isIPv4(bare) && !isIPv6(bare)) || visible(bare)) return value;
  return MASK.repeat([...host].length) + port;
}

// `[…m` is the tail of an ANSI colour code (ESC stays in place) that may directly precede an address
const CANDIDATE =
  /(^|\[[\d;]*m|[^\w.])(?:((?:[0-9a-f]{0,4}:){2,7}(?:[0-9a-f]{1,4}|\d{1,3}(?:\.\d{1,3}){3})?)(?![\w:]|\.\d)|((?:\d{1,3}\.){3}\d{1,3})(?!\w|\.\d))/gi;

/** Masks IP literals inside free text such as console output (keeps ANSI codes and surrounding text). */
export function redactLine(line: string): string {
  return line.replace(CANDIDATE, (m, lead: string, v6?: string, v4?: string) => {
    const a = v6 ?? v4 ?? '';
    if ((v4 ? !isIPv4(a) : !isIPv6(a)) || visible(a)) return m;
    return lead + MASK.repeat(a.length);
  });
}

const read = () => {
  try {
    return globalThis.localStorage?.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
export const useRedact = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: read(),
  set: (on) => {
    try {
      globalThis.localStorage?.setItem(KEY, on ? '1' : '0');
    } catch {
      /* private mode: keep it for this tab only */
    }
    set({ on });
  },
}));

/** Returns the value masked when privacy mode is on. */
export function useAddr(value: string | null | undefined): string {
  const on = useRedact((s) => s.on);
  return on ? maskAddress(value) : (value ?? '');
}

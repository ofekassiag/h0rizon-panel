// Friendly schedule steps built from core Calagopus step types (no new step kinds exist in 1.2.9):
// - Switch instance: stop, wait until offline, write the slug into `/.h0/active` (what the launcher starts, see
//   HOW_IT_WORKS §7), start. The Java image is not changed, so it suits instances on the same Java.
// - Discord message: an `http_request` POST of `{"content": …}` to a Discord webhook URL (Wings sends it).
import { ACTIVE_FILE } from '../minecraft/gameRoot';
import { type Action, defaultAction } from './model';

const DISCORD = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
export const isDiscordWebhook = (url: string) => DISCORD.test(url.trim());

export function switchInstanceSteps(slug: string): Action[] {
  return [
    { ...defaultAction('send_power'), action: 'stop' },
    { ...defaultAction('wait_for_state'), state: 'offline', timeout: 120_000 },
    { ...defaultAction('write_file'), file: ACTIVE_FILE, content: `${slug}\n`, append: false },
    { ...defaultAction('send_power'), action: 'start' },
  ] as Action[];
}

/** The slug a step switches to, when it is the `/.h0/active` write of a Switch instance. */
export function switchTarget(a: Action): string | null {
  if (a.type !== 'write_file') return null;
  const x = a as { file?: unknown; content?: unknown };
  if (x.file !== ACTIVE_FILE && x.file !== ACTIVE_FILE.slice(1)) return null;
  return typeof x.content === 'string' ? x.content.trim() || null : null;
}

export function discordStep(url: string, message: string): Action {
  return {
    ...defaultAction('http_request'),
    method: 'post',
    url: url.trim(),
    headers: [{ name: 'Content-Type', value: 'application/json' }],
    body: JSON.stringify({ content: message.slice(0, 2000) }),
  } as Action;
}

/** `{url, message}` when the step is a message request (POST of `{"content"}`) we can edit; null otherwise. */
export function discordOf(a: Action): { url: string; message: string } | null {
  if (a.type !== 'http_request') return null;
  const x = a as { url?: unknown; body?: unknown; method?: unknown };
  const url = typeof x.url === 'string' ? x.url : '';
  if (x.method !== 'post') return null;
  if (typeof x.body !== 'string') return null;
  try {
    const b = JSON.parse(x.body) as { content?: unknown };
    return typeof b.content === 'string' ? { url, message: b.content } : null;
  } catch {
    return null;
  }
}

/** Moves one item from `from` to before `to` (drag and drop), returning a new array. */
export function reorder<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length || to < 0 || to > out.length || from === to) return out;
  const [x] = out.splice(from, 1);
  out.splice(to > from ? to - 1 : to, 0, x as T);
  return out;
}

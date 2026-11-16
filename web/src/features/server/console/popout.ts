// The pop-out console: one small window per server, named h0-console-<id> so a second click focuses it
// (REBUILD_PLAN §10; same idea as the stock openConsolePopout).
import { platform } from '@h0/core/platform';

export function popoutUrl(id: string): string {
  return `/popout/${encodeURIComponent(id)}`;
}

export function openConsolePopout(id: string): boolean {
  return platform().openWindow(popoutUrl(id), `h0-console-${id}`, 'popup,width=960,height=640');
}

// The pop-out console: one small window per server, named h0-console-<id> so a second click focuses it
// (REBUILD_PLAN §10; same idea as the stock openConsolePopout).
export function popoutUrl(id: string): string {
  return `/popout/${encodeURIComponent(id)}`;
}

export function openConsolePopout(id: string): Window | null {
  const w = window.open(popoutUrl(id), `h0-console-${id}`, 'popup,width=960,height=640');
  w?.focus();
  return w;
}

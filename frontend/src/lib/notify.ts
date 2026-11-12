import { create } from 'zustand';

/**
 * Opt-in desktop notifications (per browser). Shown only when the tab is in the background and the
 * browser permission is granted; the console socket calls `notify` for stops, installs and backups.
 */
const KEY = 'h0:notify';
const read = () => {
  try {
    return globalThis.localStorage?.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export const useNotify = create<{ on: boolean; set: (on: boolean) => Promise<boolean> }>((set) => ({
  on: read(),
  set: async (on) => {
    if (on) {
      if (!notificationsSupported()) return false;
      const p =
        Notification.permission === 'default'
          ? await Notification.requestPermission()
          : Notification.permission;
      if (p !== 'granted') return false;
    }
    try {
      globalThis.localStorage?.setItem(KEY, on ? '1' : '0');
    } catch {
      /* private mode */
    }
    set({ on });
    return true;
  },
}));

export function notify(title: string, body: string, tag?: string) {
  if (!useNotify.getState().on || !notificationsSupported() || Notification.permission !== 'granted') return;
  if (typeof document !== 'undefined' && !document.hidden) return; // the page shows it already
  try {
    const n = new Notification(title, { body, tag, icon: '/favicon.svg' });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}

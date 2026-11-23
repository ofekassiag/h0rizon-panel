// The admin shell's own state (D-039): whether the sidebar is folded to an icon rail. Kept per browser.
import { create } from 'zustand';

const KEY = 'h0:admin-sidebar';
const read = () => {
  try {
    return localStorage.getItem(KEY) === 'rail';
  } catch {
    return false;
  }
};

export const useAdminChrome = create<{ rail: boolean; toggleRail: () => void }>((set, get) => ({
  rail: read(),
  toggleRail: () => {
    const rail = !get().rail;
    set({ rail });
    try {
      localStorage.setItem(KEY, rail ? 'rail' : 'full');
    } catch {
      /* private mode */
    }
  },
}));

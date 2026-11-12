import { create } from 'zustand';

export type Theme = 'dark' | 'light';

function readTheme(): Theme {
  try {
    const t = localStorage.getItem('h0.theme');
    if (t === 'light' || t === 'dark') return t;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--chrome').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg || '#000');
}

interface UiState {
  theme: Theme;
  sidebarOpen: boolean; // mobile slide-over
  sidebarHidden: boolean; // desktop Ctrl+B
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  setSidebarOpen: (v: boolean) => void;
  toggleSidebarHidden: () => void;
}

export const useUi = create<UiState>((set, get) => ({
  theme: typeof document === 'undefined' ? 'dark' : readTheme(),
  sidebarOpen: false,
  sidebarHidden: false,
  setTheme: (theme) => {
    try {
      localStorage.setItem('h0.theme', theme);
    } catch {
      /* ignore */
    }
    applyTheme(theme);
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  toggleSidebarHidden: () => set((s) => ({ sidebarHidden: !s.sidebarHidden })),
}));

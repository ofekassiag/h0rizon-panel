// Theme: Dark (OLED, default), Light, Charcoal; "system" follows prefers-color-scheme to Dark or Light.
// Sets data-theme on <html>; remembered per browser (try/catch: storage may be unavailable).
import { create } from 'zustand';

export type Theme = 'dark' | 'light' | 'charcoal';
export type ThemeChoice = Theme | 'system';
const KEY = 'h0:theme';

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'dark' || v === 'light' || v === 'charcoal' || v === 'system') return v;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

export function resolveTheme(choice: ThemeChoice): Theme {
  if (choice !== 'system') return choice;
  const light = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;
  return light ? 'light' : 'dark';
}

export function applyTheme(choice: ThemeChoice) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolveTheme(choice);
}

interface ThemeState {
  choice: ThemeChoice;
  setChoice: (c: ThemeChoice) => void;
}

export const useTheme = create<ThemeState>((set) => ({
  choice: read(),
  setChoice: (choice) => {
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      /* storage unavailable */
    }
    applyTheme(choice);
    set({ choice });
  },
}));

/** Call once at startup: applies the stored theme and follows system changes when "system" is chosen. */
export function initTheme() {
  applyTheme(useTheme.getState().choice);
  if (typeof matchMedia !== 'function') return;
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (useTheme.getState().choice === 'system') applyTheme('system');
  });
}

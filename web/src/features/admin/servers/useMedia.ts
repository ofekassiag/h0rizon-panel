import { useSyncExternalStore } from 'react';

/** Whether a media query matches now, kept current (false where matchMedia is missing, as in tests). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (on) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const m = window.matchMedia(query);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  );
}

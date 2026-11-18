// Phones (owner 2026-11-17): the bottom bar stays, the top bars slide away while you scroll down and come back as
// soon as you scroll up. Sets `data-hide` on the shell root; CSS does the motion (none under reduced motion).
import { type RefObject, useEffect } from 'react';

export function useHideOnScroll(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const phone = window.matchMedia('(max-width: 860px)');
    let last = window.scrollY;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const el = root.current;
      if (!el) return;
      const y = window.scrollY;
      if (!phone.matches || y < 96) el.removeAttribute('data-hide');
      else if (y > last + 6) el.setAttribute('data-hide', '');
      else if (y < last - 6) el.removeAttribute('data-hide');
      last = y;
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener('scroll', on, { passive: true });
    phone.addEventListener('change', on);
    return () => {
      window.removeEventListener('scroll', on);
      phone.removeEventListener('change', on);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [root]);
}

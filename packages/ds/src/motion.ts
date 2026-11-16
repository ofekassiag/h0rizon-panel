// Motion helpers (owner rule 2026-11-16: "do more animations"). A sliding indicator behind the active item of a tab
// bar, segmented control, range picker or nav bar, like the design system's own NavBar (`.tnav .ind`, positioned by
// its preview script). CSS in styles/glue.css; transitions are off under prefers-reduced-motion.
import { type RefObject, useLayoutEffect, useRef } from 'react';

const ACTIVE =
  ':scope > [aria-checked="true"], :scope > [aria-selected="true"], :scope > [aria-current="page"], :scope > .on';

function place(box: HTMLElement, ind: HTMLElement, animate: boolean) {
  const a = box.querySelector<HTMLElement>(ACTIVE);
  if (!a) {
    ind.style.opacity = '0';
    return;
  }
  if (!animate) ind.style.transition = 'none';
  ind.style.width = `${a.offsetWidth}px`;
  ind.style.height = `${a.offsetHeight}px`;
  ind.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
  ind.style.setProperty('--x', `${a.offsetLeft}px`);
  ind.style.opacity = '1';
  if (!animate) {
    void ind.offsetWidth; // apply the jump before turning transitions back on
    ind.style.transition = '';
  }
}

/**
 * Returns a ref for the container. `active` is whatever identifies the selected item (its value); when it changes the
 * indicator slides there. `kind: 'nav'` uses the design system's `.tnav .ind` look (`.tn.js`); 'pill' uses ours.
 */
export function useSlider<T extends HTMLElement>(
  active: unknown,
  kind: 'pill' | 'nav' = 'pill',
): RefObject<T | null> {
  const ref = useRef<T>(null);
  const ind = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const span = document.createElement('span');
    span.className = kind === 'nav' ? 'ind' : 'h0-ind';
    span.setAttribute('aria-hidden', 'true');
    // appended last: React inserts its own children before it or after it without caring, and no CSS sibling rule
    // of the design system targets a trailing span
    box.appendChild(span);
    box.classList.add(kind === 'nav' ? 'js' : 'h0-slide');
    ind.current = span;
    place(box, span, false);
    const ro =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place(box, span, false));
    ro?.observe(box);
    void document.fonts?.ready.then(() => place(box, span, false));
    return () => {
      ro?.disconnect();
      span.remove();
      box.classList.remove(kind === 'nav' ? 'js' : 'h0-slide');
      ind.current = null;
    };
  }, [kind]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: slide whenever the active item changes
  useLayoutEffect(() => {
    if (ref.current && ind.current) place(ref.current, ind.current, true);
  }, [active]);
  return ref;
}

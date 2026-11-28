// Motion helpers (owner rule 2026-11-16: "do more animations"). A sliding indicator behind the active item of a tab
// bar, segmented control, range picker or nav bar, like the design system's own NavBar (`.tnav .ind`, positioned by
// its preview script). CSS in styles/glue.css; transitions are off under prefers-reduced-motion.
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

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

/**
 * Hover glide (owner 2026-11-17: nav hover "looks cheap and too cut out"): one soft pill under the hovered item that
 * glides from item to item instead of each item lighting up on its own. `selector` picks the items inside the box;
 * `inset` shrinks the pill (px) so it sits inside the item. Under reduced motion it only fades (CSS).
 */
export function useHoverGlide<T extends HTMLElement>(
  ref: RefObject<T | null>,
  selector: string,
  inset = 2,
): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const pill = document.createElement('span');
    pill.className = 'h0-glide';
    pill.setAttribute('aria-hidden', 'true');
    box.appendChild(pill);
    box.classList.add('h0-glider');
    let shown = false;
    let cur: HTMLElement | null = null;
    const move = (el: HTMLElement) => {
      cur = el;
      const b = box.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const x = r.left - b.left + box.scrollLeft + inset;
      const y = r.top - b.top + box.scrollTop + inset;
      // the first hover appears in place (fade only); later ones glide
      pill.classList.toggle('jump', !shown);
      pill.style.transform = `translate(${x}px, ${y}px)`;
      pill.style.width = `${Math.max(0, r.width - inset * 2)}px`;
      pill.style.height = `${Math.max(0, r.height - inset * 2)}px`;
      pill.style.opacity = '1';
      shown = true;
    };
    const over = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.(selector) as HTMLElement | null;
      if (el && box.contains(el)) move(el);
    };
    const leave = () => {
      pill.style.opacity = '0';
      shown = false;
      cur = null;
    };
    // the hovered item can change size or place under the pointer (a click makes another tab current and the tabs
    // re-flow): follow it instead of staying at the old box
    const follow = () => {
      if (cur?.isConnected) move(cur);
    };
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(follow);
    ro?.observe(box);
    for (const el of box.querySelectorAll<HTMLElement>(selector)) ro?.observe(el);
    // a tab becoming current moves the others without resizing the hovered one
    const mo =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => requestAnimationFrame(follow));
    mo?.observe(box, { subtree: true, attributes: true, attributeFilter: ['aria-current', 'aria-selected'] });
    box.addEventListener('pointerover', over);
    box.addEventListener('focusin', over);
    box.addEventListener('pointerleave', leave);
    box.addEventListener('focusout', leave);
    return () => {
      box.removeEventListener('pointerover', over);
      box.removeEventListener('focusin', over);
      box.removeEventListener('pointerleave', leave);
      box.removeEventListener('focusout', leave);
      ro?.disconnect();
      mo?.disconnect();
      pill.remove();
      box.classList.remove('h0-glider');
    };
  }, [ref, selector, inset]);
}

/**
 * Step swap for a multi-step dialog: the class for the step body, `h0-in-r` after a step forward and `h0-in-l` after
 * one back (glue.css view-swap classes: mirrored in RTL, off under reduced motion), '' before the first change and
 * while `open` is false (so a reset while closed doesn't slide on the next open). Put it on the body with
 * `key={step}` so each step mounts fresh and plays it.
 */
export function useStepSlide(step: number, open = true): string {
  const [seen, setSeen] = useState({ step, cls: '' });
  const cls = !open ? '' : seen.step === step ? seen.cls : step > seen.step ? 'h0-in-r' : 'h0-in-l';
  if (seen.step !== step || seen.cls !== cls) setSeen({ step, cls });
  return cls;
}

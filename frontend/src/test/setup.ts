import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { closeAllDialogs } from '@/components/ui/Dialog';

// the dialog store is global: a dialog left open by one test would cover (aria-hide) the next one
afterEach(() => closeAllDialogs());

// jsdom lacks these; Radix (shadcn/ui Select, DropdownMenu) calls them.
const proto = Element.prototype as unknown as Record<string, unknown>;
proto.hasPointerCapture ??= () => false;
proto.setPointerCapture ??= () => {};
proto.releasePointerCapture ??= () => {};
proto.scrollIntoView ??= () => {};
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

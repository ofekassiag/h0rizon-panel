// The dock slot (Variant 9, owner 2026-11-28): on Marketplace pages the shell's tab bar is the marketplace's own bar.
// The shell renders an empty dock and provides its element here; MarketShell portals its title, search, library and
// category pills into it. Outside the shell (tests, no provider) the content renders in place.
import { createContext, type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';

export const DockSlot = createContext<HTMLElement | null | undefined>(undefined);

export function InDock({ children }: { children: ReactNode }) {
  const slot = useContext(DockSlot);
  if (slot === undefined) return <>{children}</>;
  // provider present but the dock has not mounted yet: render nothing for that one frame
  return slot ? createPortal(children, slot) : null;
}

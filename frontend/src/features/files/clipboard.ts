import { create } from 'zustand';

/** In-app file clipboard (stock files.cut/copy/paste shortcuts). Lives for the tab, per server. */
export type Clip = { serverId: string; mode: 'cut' | 'copy'; dir: string; names: string[] };
export const useFileClipboard = create<{ clip: Clip | null; set: (c: Clip | null) => void }>((set) => ({
  clip: null,
  set: (clip) => set({ clip }),
}));

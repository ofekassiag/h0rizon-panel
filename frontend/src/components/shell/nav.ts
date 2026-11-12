import type { IconName } from '@/components/ui/Icon';

export interface ServerSection {
  id: string;
  label: string;
  icon: IconName;
  /** Calagopus permission needed to see the section (UI hint only). */
  perm?: string;
  phase: number; // roadmap phase that implements it (plan.md §39)
}

/** Prototype order (design/Minecraft_server_panel.html NAV) + Activity from the brief §6. Console is the server home. */
export const SERVER_SECTIONS: ServerSection[] = [
  { id: '', label: 'Console', icon: 'list', phase: 4 }, // Overview + Console merged (owner request)
  { id: 'instances', label: 'Instances', icon: 'box', phase: 5 },
  { id: 'files', label: 'Files', icon: 'folder', perm: 'files.read', phase: 7 },
  { id: 'players', label: 'Players', icon: 'at', perm: 'control.read-console', phase: 7 },
  { id: 'addons', label: 'Add-ons', icon: 'store', perm: 'files.create', phase: 8 },
  { id: 'properties', label: 'Properties', icon: 'list', perm: 'files.read-content', phase: 7 },
  { id: 'databases', label: 'Databases', icon: 'layers', perm: 'databases.read', phase: 7 },
  { id: 'schedules', label: 'Schedules', icon: 'clock', perm: 'schedules.read', phase: 7 },
  { id: 'users', label: 'Users', icon: 'at', perm: 'subusers.read', phase: 7 },
  { id: 'backups', label: 'Backups', icon: 'shield', perm: 'backups.read', phase: 7 },
  { id: 'network', label: 'Network', icon: 'globe', perm: 'allocations.read', phase: 7 },
  { id: 'startup', label: 'Startup', icon: 'bulb', perm: 'startup.read', phase: 7 },
  { id: 'settings', label: 'Settings', icon: 'gear', phase: 7 },
  { id: 'activity', label: 'Activity', icon: 'clock', perm: 'activity.read', phase: 7 },
];

// Extension v1.2 data for Settings (Users, Network & firewall) [Verified: source extension/com_ofekassiag_h0rizon/src/
// routes/v12.rs, extras/people.rs, extras/firewall.rs; built, not installed]. Reads answer `null` without v1.2 (404),
// so each screen keeps its v1.1 look.
import { useQuery } from '@tanstack/react-query';
import { read, S, write } from './extras';

/* ---------------- Users: last active, invite not joined (`subusers.read`) ---------------- */

export interface SubuserActivity {
  /** keyed by user uuid */
  subusers: Record<string, { last_active: string | null; joined: boolean }>;
  source: string;
}
export const useSubuserActivity = (server: string, enabled: boolean) =>
  useQuery({
    queryKey: ['server', server, 'h0rizon', 'subusers-activity'],
    queryFn: () => read<SubuserActivity>(`${S(server)}/subusers/activity`),
    enabled,
    retry: false,
    staleTime: 60_000,
  });

/* ---------------- Firewall rule notes (`firewall.read` / `firewall.update`) ---------------- */

export interface FirewallNotes {
  /** one entry per rule in core's current order */
  rules: { index: number; key: string; note: string | null }[];
}
export const firewallNotesKey = (server: string) => ['server', server, 'h0rizon', 'firewall-notes'];
export const useFirewallNotes = (server: string, enabled: boolean) =>
  useQuery({
    queryKey: firewallNotesKey(server),
    queryFn: () => read<FirewallNotes>(`${S(server)}/firewall/notes`),
    enabled,
    retry: false,
  });
/** Empty `note` removes it. The index is the rule's position in core's list as saved. */
export const putFirewallNote = (server: string, index: number, note: string) =>
  write<FirewallNotes>('PUT', `${S(server)}/firewall/notes`, { index, note });

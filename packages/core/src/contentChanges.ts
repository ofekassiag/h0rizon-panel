// Content › Recently changed, with who did it ("Alex installed LuckPerms", "Steve turned off Dynmap").
// Sources [Verified: Calagopus 1.2.9 files/rename.rs logs `server:file.rename` {directory, files:[{from,to}]};
// extension routes/engine.rs logs `h0rizon:market.job.create` {job, kind, instance, …} with the user who started it]:
// - turning a jar off or on is a core rename into or out of `<dir>/.disabled/`, so the server activity log names
//   the person directly;
// - installs and updates come from the engine's manifest (`installed_at`); the job that wrote them is the
//   `market.job.create` entry just before, which names the person. Without a match the line has no name.
import { nameFromFile } from './content';

export interface ChangeActivity {
  event: string;
  data: unknown;
  created: string;
  is_schedule?: boolean;
  user?: { username: string } | null;
}
export interface ChangeItem {
  name: string;
  version: string | null;
  installed_at?: string | null;
  origin?: string | null;
}
export interface Change {
  verb: 'installed' | 'updated' | 'turned off' | 'turned on' | 'removed';
  name: string;
  version?: string | null;
  who: string | null;
  at: string;
}

const base = (p: string) => p.split('/').pop() ?? p;
const who = (a: ChangeActivity) => a.user?.username ?? (a.is_schedule ? 'A schedule' : null);
/** A job's install lands within this long after the job was created. */
const WINDOW = 20 * 60_000;

export function recentChanges(items: ChangeItem[], acts: ChangeActivity[], max = 5): Change[] {
  const out: Change[] = [];
  const jobs = acts
    .filter((a) => a.event === 'h0rizon:market.job.create')
    .map((a) => ({ a, t: Date.parse(a.created), kind: String((a.data as { kind?: unknown })?.kind ?? '') }))
    .filter((j) => !Number.isNaN(j.t));
  for (const a of acts) {
    if (a.event !== 'server:file.rename') continue;
    const files = (a.data as { files?: { from?: string; to?: string }[] } | null)?.files ?? [];
    for (const f of files) {
      if (!f.from || !f.to || !/\.jar$/i.test(f.to)) continue;
      const off = f.to.includes('.disabled/') && !f.from.includes('.disabled/');
      const on = f.from.includes('.disabled/') && !f.to.includes('.disabled/');
      if (!off && !on) continue;
      out.push({
        verb: off ? 'turned off' : 'turned on',
        name: nameFromFile(base(f.to)).name,
        who: who(a),
        at: a.created,
      });
    }
  }
  for (const i of items) {
    if (!i.installed_at) continue;
    const t = Date.parse(i.installed_at);
    const job = jobs.filter((j) => j.t <= t + 60_000 && t - j.t <= WINDOW).sort((x, y) => y.t - x.t)[0];
    out.push({
      verb: job?.kind === 'update' ? 'updated' : 'installed',
      name: i.name,
      version: i.version,
      who: job ? who(job.a) : null,
      at: i.installed_at,
    });
  }
  return out.sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).slice(0, max);
}

/** "Alex installed LuckPerms 5.4" / "Installed LuckPerms 5.4" when nobody is known. */
export function changeText(c: Change): string {
  const what = `${c.name}${c.version ? ` ${c.version}` : ''}`;
  return c.who ? `${c.who} ${c.verb} ${what}` : `${c.verb[0]?.toUpperCase()}${c.verb.slice(1)} ${what}`;
}

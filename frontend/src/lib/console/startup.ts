/**
 * Boot progress of a Minecraft server, read from its console while it is starting. Stages follow the log lines
 * Vanilla, Paper, Purpur, Fabric and Forge print on every boot; the world step uses "Preparing spawn area: N%"
 * when the server prints it (1.20.5+ prints the newer "Preparing start region" only, so that stage has no %).
 */
export type BootStage = 'boot' | 'libraries' | 'plugins' | 'world' | 'done';

export const STAGE_LABEL: Record<BootStage, string> = {
  boot: 'Starting the Java process…',
  libraries: 'Loading the server…',
  plugins: 'Loading plugins and mods…',
  world: 'Preparing the world…',
  done: 'Ready',
};

const RULES: [BootStage, RegExp][] = [
  ['done', /\bDone \(([\d.,]+)s\)!/],
  ['world', /Preparing (level|start region|spawn area)/],
  [
    'plugins',
    /Loading \d+ (plugins?|mods?)\b|Loaded \d+ mods?\b|\] Loading \S+ v\S+|Enabling \S+ v\S+|Loading mods\b/i,
  ],
  [
    'libraries',
    /Loading libraries|Starting minecraft server version|Loading properties|Downloading |Applying patches|Starting org\.bukkit|Environment: /i,
  ],
];
const ORDER: BootStage[] = ['boot', 'libraries', 'plugins', 'world', 'done'];
const BASE: Record<BootStage, number> = { boot: 4, libraries: 18, plugins: 38, world: 60, done: 100 };
/** Panel/Wings lines that mark a fresh start: only the lines after the last one belong to this boot. */
const START =
  /(server marked as starting|starting server|container (is )?starting|Pulling Docker container)/i;

export interface BootProgress {
  stage: BootStage;
  percent: number;
  label: string;
  /** seconds the server reported for "Done (…s)!" */
  doneIn?: number;
}

export function bootProgress(lines: readonly { text: string; sys?: boolean }[]): BootProgress {
  let from = Math.max(0, lines.length - 600);
  for (let i = lines.length - 1; i >= from; i--)
    if (lines[i]?.sys && START.test(lines[i]?.text ?? '')) {
      from = i + 1;
      break;
    }
  let stage: BootStage = 'boot';
  let spawn: number | null = null;
  let doneIn: number | undefined;
  for (let i = from; i < lines.length; i++) {
    const t = lines[i]?.text ?? '';
    for (const [st, re] of RULES) {
      const m = re.exec(t);
      if (!m) continue;
      if (ORDER.indexOf(st) > ORDER.indexOf(stage)) stage = st;
      if (st === 'done') doneIn = Number((m[1] ?? '').replace(',', '.')) || undefined;
      break;
    }
    const sp = /Preparing spawn area: (\d{1,3})%/.exec(t);
    if (sp) spawn = Math.min(100, Number(sp[1]));
  }
  const percent = stage === 'world' && spawn != null ? Math.round(BASE.world + spawn * 0.35) : BASE[stage];
  return { stage, percent, label: STAGE_LABEL[stage], doneIn };
}

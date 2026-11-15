/**
 * Console line categories for the level filter. Works on plain text (ANSI removed) of Minecraft-style logs:
 * `[12:00:00 WARN]: …` (Paper), `[12:00:00] [Server thread/ERROR]: …` (Vanilla/Fabric/Forge), JVM stack traces.
 * Lines Wings/the panel inject (`sys`) are their own category.
 */
export type LogLevel = 'error' | 'warn' | 'info' | 'chat' | 'system';

export const LEVELS: { id: LogLevel; label: string }[] = [
  { id: 'error', label: 'Errors' },
  { id: 'warn', label: 'Warnings' },
  { id: 'info', label: 'Info' },
  { id: 'chat', label: 'Chat & players' },
  { id: 'system', label: 'Panel' },
];

const ERROR =
  /\b(ERROR|SEVERE|FATAL)\b|^\s*(at |Caused by: |\S+(Exception|Error)(: |$))|^\s*\.\.\. \d+ more$/;
const WARN = /\bWARN(ING)?\b/;
/** after the log prefix: `<Name> hello`, `[Server] hi`, `Name joined/left the game`, deaths are too varied */
const CHAT =
  /]: (?:\[Not Secure\] )?<[^>\s]{1,32}> |]: \[Server\] |]: [A-Za-z0-9_]{1,16} (joined|left) the game\b|]: [A-Za-z0-9_]{1,16} has made the advancement |]: [A-Za-z0-9_]{1,16}\[\/[\d.:]+\] logged in\b/;

export function classify(text: string, sys = false): LogLevel {
  if (sys) return 'system';
  if (ERROR.test(text)) return 'error';
  if (WARN.test(text)) return 'warn';
  if (CHAT.test(text)) return 'chat';
  return 'info';
}

export type LevelCounts = Record<LogLevel, number>;

export function countLevels(levels: readonly LogLevel[]): LevelCounts {
  const c: LevelCounts = { error: 0, warn: 0, info: 0, chat: 0, system: 0 };
  for (const l of levels) c[l]++;
  return c;
}

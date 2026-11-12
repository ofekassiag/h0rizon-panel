/**
 * Schedule import/export files, like stock (ServerSchedules / ScheduleRow use js-yaml): `.json`, `.yml`
 * and `.yaml`. js-yaml is loaded only when a YAML file is read or written. YAML is parsed with the
 * CORE schema (no custom tags), and the result must be a plain object.
 */
export const SCHEDULE_FILE_ACCEPT = '.json,.yml,.yaml,application/json';

export const MAX_SCHEDULE_FILE = 1024 * 1024;

export async function parseScheduleFile(name: string, text: string): Promise<Record<string, unknown>> {
  if (text.length > MAX_SCHEDULE_FILE) throw new Error('This file is too large to be a schedule export.');
  let data: unknown;
  if (/\.json$/i.test(name)) data = JSON.parse(text);
  else if (/\.ya?ml$/i.test(name)) {
    const { load, CORE_SCHEMA } = await import('js-yaml');
    // no alias expansion: a "billion laughs" file would blow up when re-serialised for the import request
    data = load(text, { schema: CORE_SCHEMA, maxAliases: 0 });
  } else throw new Error('Choose a .json, .yml or .yaml schedule export.');
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('This file does not contain a schedule.');
  return data as Record<string, unknown>;
}

export async function scheduleFileText(data: unknown, format: 'json' | 'yaml'): Promise<string> {
  if (format === 'json') return JSON.stringify(data, null, 2);
  const { dump } = await import('js-yaml');
  return dump(data);
}

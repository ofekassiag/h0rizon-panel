// Console lines that mean the server can't start until the user acts (ported from v1 ConsolePage, checked against
// real Paper/Vanilla output there).

/** Minecraft refuses to start until eula.txt says eula=true. */
export const EULA_LINE = /You need to agree to the EULA|eula\.txt for more info/i;

/**
 * eula.txt exists but doesn't say eula=true (Minecraft writes eula=false on its first start, then exits). Wings
 * sends no console history for an offline server (`send_offline_server_logs: false`), so after a reload the file is
 * the only sign left. A missing file (`null`) means the server hasn't run yet: nothing to accept.
 */
export function eulaPending(text: string | null | undefined): boolean {
  if (text == null) return false;
  return !/^\s*eula\s*=\s*true\s*$/im.test(text);
}

/** Typical JVM/Minecraft messages when the image's Java is too old or too new for the server jar. */
export const JAVA_LINE =
  /UnsupportedClassVersionError|has been compiled by a more recent version of the Java Runtime|requires running the server with Java \d+|Unsupported Java detected|class file version \d+/i;

/** "...class file version 65.0" → Java 21 (major = version - 44); "Java 21" → 21. Newest line wins. */
export function requiredJava(lines: readonly string[]): number | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i] ?? '';
    const cf = /class file version (\d+)/i.exec(l);
    if (cf) return Number(cf[1]) - 44;
    const j = /(?:requires running the server with|needs at least) Java (\d+)/i.exec(l);
    if (j) return Number(j[1]);
  }
  return null;
}

/** The image (from the egg's label → image map) that names the Java version, if any. */
export function imageForJava(images: Record<string, string>, java: number | null): string | null {
  if (!java) return null;
  const re = new RegExp(`(java|jdk|jre|temurin)[_ :-]?${java}\\b`, 'i');
  return Object.entries(images).find(([label, img]) => re.test(`${label} ${img}`))?.[1] ?? null;
}

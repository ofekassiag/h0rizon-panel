/** SQLite detection as in the stock UI (lib/files/files.ts @550027d): mime type or file extension. */
export const SQLITE_EXT = ['.db', '.db3', '.sqlite', '.sqlite3'];
export const isSqlite = (name: string, mime?: string) =>
  mime === 'application/vnd.sqlite3' ||
  mime === 'application/x-sqlite3' ||
  SQLITE_EXT.some((s) => name.toLowerCase().endsWith(s));

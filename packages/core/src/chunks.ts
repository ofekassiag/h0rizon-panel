/** True when a lazy route failed because its script chunk is gone (a deploy replaced it) or the network dropped. */
export function isChunkError(e: unknown) {
  return (
    e instanceof Error &&
    /dynamically imported module|Importing a module script failed|Failed to fetch|error loading/i.test(
      e.message,
    )
  );
}

/**
 * Per-key serial task queue for cloud sync pushes.
 *
 * Pushes for the same table must land on the server in the order
 * they were queued: a slow older payload arriving after a newer
 * one would resurrect stale data (last-write-wins on the server).
 * Each key gets its own chain; different keys still run in
 * parallel. A failed task never blocks the chain.
 */
export function createSerialQueue() {
  const chains = new Map<string, Promise<unknown>>();
  return {
    run<T>(key: string, task: () => Promise<T>): Promise<T> {
      const prev = chains.get(key) || Promise.resolve();
      const next = prev.then(task, task);
      chains.set(
        key,
        next.catch(() => undefined)
      );
      return next;
    },
  };
}

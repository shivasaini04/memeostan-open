// What is the same for everyone and asked for by every open screen, kept in memory for a
// moment. Many requests at once share one read. The server is a single process; with more
// of them, each would be at most this moment behind.

const kept = new Map<string, { until: number; value: Promise<unknown> }>();
let keeping = true;

export function shared<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const t = Date.now();
  const known = kept.get(key);
  if (known && known.until > t) return known.value as Promise<T>;
  const value = load();
  if (!keeping) return value;
  const entry = { until: t + ms, value };
  kept.set(key, entry);
  value.catch(() => {
    if (kept.get(key) === entry) kept.delete(key); // the next one tries again
  });
  return value;
}

/** After a change that has to show at once: this key, or everything. */
export function forget(key?: string): void {
  if (key === undefined) kept.clear();
  else kept.delete(key);
}

/** Tests move the clock and the data by hand, so they keep nothing. */
export function setKeeping(on: boolean): void {
  keeping = on;
  kept.clear();
}

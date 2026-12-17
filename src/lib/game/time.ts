// UTC days and weeks. The clock is injectable so tests can cross them.

export const DAY_MS = 86_400_000;

let clock: () => number = Date.now;
export const now = () => clock();
export function setClock(fn: () => number = Date.now) {
  clock = fn;
}

export const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
export const startOf = (day: string) => Date.parse(day);
export const dayAfter = (day: string) => dayOf(startOf(day) + DAY_MS);

/** Monday 00:00 UTC of the week containing t. */
export function weekStart(t: number): number {
  const sinceMonday = (new Date(t).getUTCDay() + 6) % 7;
  return (Math.floor(t / DAY_MS) - sinceMonday) * DAY_MS;
}

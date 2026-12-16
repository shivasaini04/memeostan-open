// "Today in Memeostan": the three latest things that really happened, worked out
// from the reigns and decrees. Nothing is logged just for this.

import { gameDb, type LawDoc, type ReignDoc } from "./db";
import { DAY_MS, now, weekStart } from "./time";
import type { Law } from "./types";

interface Input {
  reign: ReignDoc | null;
  brink: boolean; // one more rebel point would topple the ruler
  law: Law;
  tomorrow: LawDoc | undefined;
}

export async function headlines({ reign, brink, law, tomorrow }: Input): Promise<string[]> {
  const { reigns } = await gameDb();
  const t = now();
  const midnight = Math.floor(t / DAY_MS) * DAY_MS;
  const recent = await reigns
    .find({ week: { $gte: weekStart(t) - 7 * DAY_MS }, rulerUid: { $ne: null } })
    .sort({ week: -1, seq: -1 })
    .toArray();

  const events: [at: number, text: string][] = recent.map((r) => {
    // An election is recorded on the first visit but happens when the week turns.
    if (r.via === "election") return [r.week, `${r.rulerName} won the throne by election.`];
    if (r.via === "founding") return [r.startedAt, `${r.rulerName} took the throne as first dictator.`];
    const fallen = recent.find((p) => p.week === r.week && p.seq === r.seq - 1);
    return [
      r.startedAt,
      fallen ? `${fallen.rulerName} has fallen. Long live ${r.rulerName}!` : `${r.rulerName} seized the throne.`,
    ];
  });
  events.push([midnight, `Today’s decree from ${law.by ?? "the palace"}: “${law.text}”`]);
  if (tomorrow) events.push([tomorrow.at ?? midnight, `${tomorrow.by} has decreed for tomorrow: “${tomorrow.text}”`]);
  // True right now, so it always leads.
  if (brink) events.push([Infinity, `Rebels are 1 point from toppling ${reign!.rulerName}.`]);

  return events.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, text]) => text);
}

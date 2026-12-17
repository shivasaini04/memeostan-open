// A private retention count. One document per (UTC day, kind, who); IPs are
// already hashed and nothing leaves our database.

import { gameDb, isDuplicate, type StatDoc } from "./db";
import { DAY_MS, dayOf, now } from "./time";

export async function record(kind: StatDoc["kind"], who: string): Promise<void> {
  try {
    const { stats } = await gameDb();
    const day = dayOf(now());
    await stats.updateOne({ _id: `${day}:${kind}:${who}` }, { $setOnInsert: { day, kind, who } }, { upsert: true });
  } catch (err) {
    if (!isDuplicate(err)) console.error("stats:", err); // counting must never break the game
  }
}

export interface DayStats {
  day: string;
  visitors: number; // distinct hashed IPs that loaded the game
  voters: number;
  returningVoters: number; // voters who had also voted on an earlier day
  writers: number; // citizens who wrote a comeback
  judges: number;
  arguers: number; // citizens who wrote in a live argument
  shares: number; // share button presses, once per IP for each duel
}

/** The last 14 UTC days, newest first. */
export async function dailyStats(): Promise<DayStats[]> {
  const { stats } = await gameDb();
  const days = Array.from({ length: 14 }, (_, i) => dayOf(now() - i * DAY_MS));
  const rows = await stats.find({ day: { $gte: days[13] } }).toArray();
  const first = await stats
    .aggregate<{ _id: string; day: string }>([{ $match: { kind: "vote" } }, { $group: { _id: "$who", day: { $min: "$day" } } }])
    .toArray();
  const firstVote = new Map(first.map((f) => [f._id, f.day]));
  return days.map((day) => {
    const of = (kind: StatDoc["kind"]) => rows.filter((r) => r.day === day && r.kind === kind);
    return {
      day,
      visitors: of("visit").length,
      voters: of("vote").length,
      returningVoters: of("vote").filter((v) => firstVote.get(v.who)! < day).length,
      writers: of("write").length,
      judges: of("judge").length,
      arguers: of("argue").length,
      shares: of("share").length,
    };
  });
}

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
  posters: number;
  returningPosters: number; // posters who had also posted on an earlier day
  shares: number; // share button presses, once per IP for each meme and for the day's law
}

/** The last 14 UTC days, newest first. */
export async function dailyStats(): Promise<DayStats[]> {
  const { stats } = await gameDb();
  const days = Array.from({ length: 14 }, (_, i) => dayOf(now() - i * DAY_MS));
  const rows = await stats.find({ day: { $gte: days[13] } }).toArray();
  const first = await stats
    .aggregate<{ _id: { kind: string; who: string }; day: string }>([
      { $match: { kind: { $in: ["vote", "post"] } } },
      { $group: { _id: { kind: "$kind", who: "$who" }, day: { $min: "$day" } } },
    ])
    .toArray();
  const firstDay = new Map(first.map((f) => [`${f._id.kind}:${f._id.who}`, f.day]));
  return days.map((day) => {
    const of = (kind: StatDoc["kind"]) => rows.filter((r) => r.day === day && r.kind === kind);
    const returning = (kind: "vote" | "post") => of(kind).filter((r) => firstDay.get(`${kind}:${r.who}`)! < day).length;
    return {
      day,
      visitors: of("visit").length,
      voters: of("vote").length,
      returningVoters: returning("vote"),
      posters: of("post").length,
      returningPosters: returning("post"),
      shares: of("share").length,
    };
  });
}

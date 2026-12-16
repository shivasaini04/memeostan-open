// Who rules now. Elections and revolutions happen lazily, here. Each new reign
// takes the next (week, seq) slot; the unique index lets exactly one caller win.

import { gameDb, isDuplicate, type ReignDoc } from "./db";
import { DAY_MS, now, weekStart } from "./time";

const WEEK_MS = 7 * DAY_MS;

export function revoltVotes(): number {
  const n = Number(process.env.MEMEOSTAN_REVOLT_VOTES);
  return Number.isInteger(n) && n > 0 ? n : 10;
}

type Claim = Pick<ReignDoc, "rulerUid" | "rulerName" | "flagMemeId" | "via">;

async function take(week: number, seq: number, claim: Claim): Promise<boolean> {
  const { reigns } = await gameDb();
  try {
    await reigns.insertOne({ _id: `${week}:${seq}`, week, seq, startedAt: now(), endsAt: week + WEEK_MS, ...claim });
    return true;
  } catch (err) {
    if (isDuplicate(err)) return false;
    throw err;
  }
}

async function latest(week: number): Promise<ReignDoc> {
  const { reigns, memes } = await gameDb();
  for (;;) {
    const found = await reigns.findOne({ week }, { sort: { seq: -1 } });
    if (found) return found;
    // Week rollover: last week's most upvoted meme takes the throne.
    const winner = await memes.findOne(
      { week: week - WEEK_MS, crownVotes: { $gte: 1 } },
      { sort: { crownVotes: -1, createdAt: 1, _id: 1 } },
    );
    await take(week, 0, {
      rulerUid: winner?.uid ?? null,
      rulerName: winner?.author ?? "",
      flagMemeId: winner?._id ?? null,
      via: "election",
    });
  }
}

/** Upvotes on guilty memes posted during this reign by anyone but the ruler. */
async function uprising(reign: ReignDoc): Promise<number> {
  const { memes } = await gameDb();
  const [row] = await memes
    .aggregate<{ n: number }>([
      { $match: { reignId: reign._id, verdict: "GUILTY", uid: { $ne: reign.rulerUid! } } },
      { $group: { _id: null, n: { $sum: "$upvotes" } } },
    ])
    .toArray();
  return row?.n ?? 0;
}

export async function currentReign(): Promise<{ reign: ReignDoc | null; upvotes: number }> {
  const { memes } = await gameDb();
  const week = weekStart(now());
  for (;;) {
    const reign = await latest(week);
    if (!reign.rulerUid) return { reign: null, upvotes: 0 };
    const upvotes = await uprising(reign);
    if (upvotes < revoltVotes()) return { reign, upvotes };
    const leader = await memes.findOne(
      { reignId: reign._id, verdict: "GUILTY", uid: { $ne: reign.rulerUid } },
      { sort: { upvotes: -1, createdAt: 1, _id: 1 } },
    );
    if (!leader) continue; // deleted meanwhile; count again
    await take(week, reign.seq + 1, {
      rulerUid: leader.uid,
      rulerName: leader.author,
      flagMemeId: leader._id,
      via: "revolution",
    });
  }
}

/** The founding dictator: replaces whoever rules this week. */
export async function found(uid: string, name: string): Promise<void> {
  const week = weekStart(now());
  for (;;) {
    const { seq, rulerUid } = await latest(week);
    if (rulerUid === uid) return;
    if (await take(week, seq + 1, { rulerUid: uid, rulerName: name, flagMemeId: null, via: "founding" })) return;
  }
}

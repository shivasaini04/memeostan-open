// Who rules now. Elections and revolutions happen lazily, here. Each new reign
// takes the next (week, seq) slot; the unique index lets exactly one caller win.

import type { Filter } from "mongodb";
import { gameDb, isDuplicate, type MemeDoc, type ReignDoc } from "./db";
import { DAY_MS, now, weekStart } from "./time";

const WEEK_MS = 7 * DAY_MS;
/** How the crown is decided: most votes, earliest on a tie. */
export const CROWN_ORDER = { crownVotes: -1, createdAt: 1, _id: 1 } as const;

export function revoltVotes(): number {
  const n = Number(process.env.MEMEOSTAN_REVOLT_VOTES);
  return Number.isInteger(n) && n > 0 ? n : 3;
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
      { sort: CROWN_ORDER },
    );
    await take(week, 0, {
      rulerUid: winner?.uid ?? null,
      rulerName: winner?.author ?? "",
      flagMemeId: winner?._id ?? null,
      via: "election",
    });
  }
}

/**
 * Points per side on the matching memes: one for every upvote, and one for each
 * player's first meme among them.
 */
export async function tally(match: Filter<MemeDoc>): Promise<{ loyal: number; rebel: number }> {
  const { memes } = await gameDb();
  const upvotes = (verdict: MemeDoc["verdict"]) => ({ $sum: { $cond: [{ $eq: ["$verdict", verdict] }, "$upvotes", 0] } });
  const total = (side: string, verdict: MemeDoc["verdict"]) => ({
    $sum: { $add: [side, { $cond: [{ $eq: ["$first", verdict] }, 1, 0] }] },
  });
  const [row] = await memes
    .aggregate<{ loyal: number; rebel: number }>([
      { $match: { ...match, official: { $ne: true } } },
      { $sort: { createdAt: 1, _id: 1 } },
      {
        $group: {
          _id: "$uid",
          first: { $first: { $cond: ["$point", "$verdict", null] } },
          loyal: upvotes("COMPLIED"),
          rebel: upvotes("GUILTY"),
        },
      },
      { $group: { _id: null, loyal: total("$loyal", "COMPLIED"), rebel: total("$rebel", "GUILTY") } },
    ])
    .toArray();
  return { loyal: row?.loyal ?? 0, rebel: row?.rebel ?? 0 };
}

export async function currentReign(): Promise<{ reign: ReignDoc | null; loyal: number; rebel: number }> {
  const { memes } = await gameDb();
  const week = weekStart(now());
  for (;;) {
    const reign = await latest(week);
    if (!reign.rulerUid) return { reign: null, loyal: 0, rebel: 0 };
    const theirs = { reignId: reign._id, uid: { $ne: reign.rulerUid } };
    const sides = await tally(theirs);
    if (sides.rebel - sides.loyal < revoltVotes()) return { reign, ...sides };
    const leader = await memes.findOne(
      { ...theirs, verdict: "GUILTY" },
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

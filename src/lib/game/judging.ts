// The country decides who won an argument.

import { cast, limit } from "./cast";
import { gameDb, isDuplicate, type FightDoc } from "./db";
import { GameError } from "./errors";
import { endSilent, isId, seatOf, view, views } from "./fights";
import { ensurePlayer } from "./players";
import { forgetRace } from "./standings";
import { record } from "./stats";
import { today } from "./throne";
import { DAY_MS, dayOf, now, startOf } from "./time";
import { REACTIONS, type FightView, type Seat } from "./types";

export const MIN_JUDGES = 3;
const BATCH = 6;
const ENOUGH = 5; // judges, after which others need them more

const judgeable = { status: "over" as const, end: { $in: ["full" as const, "silence" as const] }, hidden: { $ne: true } };

/**
 * The next few arguments to judge: today's that need judges, the latest first, then
 * the rest of today's, then those of the two days before. Never their own, nor one
 * they judged or reported. `skip` is what their screen already holds.
 */
export async function nextFights(uid: string | null, skip: string[]): Promise<FightView[]> {
  if (!uid) return [];
  await endSilent();
  const { fights, verdicts, reports } = await gameDb();
  const { _id: day } = await today();
  const from = startOf(day) - 2 * DAY_MS;
  const since = { uid, at: { $gte: from } };
  const [judged, reported] = await Promise.all([
    verdicts.find(since).project<{ fightId: string }>({ fightId: 1 }).toArray(),
    reports.find(since).project<{ item: string }>({ item: 1 }).toArray(),
  ]);
  const done = [...skip.filter(isId), ...judged.map((j) => j.fightId), ...reported.map((r) => r.item)];
  const open = { ...judgeable, a: { $ne: uid }, b: { $ne: uid }, _id: { $nin: done } };
  const find = (more: object, n: number) => fights.find({ ...open, ...more }).sort({ endedAt: -1 }).limit(n).toArray();
  const found = await find({ day, judged: { $lt: ENOUGH } }, 2 * BATCH);
  if (found.length < BATCH) found.push(...(await find({ day, judged: { $gte: ENOUGH } }, 2 * BATCH)));
  if (found.length < BATCH) found.push(...(await find({ day: { $gte: dayOf(from), $lt: day } }, 2 * BATCH)));

  // Not the same topic twice in a row, if there is another.
  const next: FightDoc[] = [];
  while (next.length < BATCH && found.length) {
    const i = found.findIndex((f) => f.law !== next[next.length - 1]?.law);
    next.push(...found.splice(Math.max(i, 0), 1));
  }
  return views(next, uid);
}

/** Arguments that ended since then: they go to every open screen, where they find their judges. */
export async function freshFights(uid: string, since: number): Promise<FightView[]> {
  const { fights, verdicts, reports } = await gameDb();
  const { _id: day } = await today();
  const docs = await fights
    .find({ ...judgeable, day, endedAt: { $gt: since }, judged: { $lt: ENOUGH }, a: { $ne: uid }, b: { $ne: uid } })
    .sort({ endedAt: -1 })
    .limit(5)
    .toArray();
  if (!docs.length) return [];
  const [done, reported] = await Promise.all([
    verdicts.distinct("fightId", { _id: { $in: docs.map((f) => `${f._id}:${uid}`) } }),
    reports.distinct("item", { uid, item: { $in: docs.map((f) => f._id) } }),
  ]);
  return views(docs.filter((f) => !done.includes(f._id) && !reported.includes(f._id)), uid);
}

/** A finished argument for its own page, or null. */
export async function getFight(id: unknown, uid: string | null): Promise<FightView | null> {
  if (!isId(id)) return null;
  await endSilent();
  const f = await (await gameDb()).fights.findOne({ _id: id, status: "over", end: { $ne: "left" }, hidden: { $ne: true } });
  return f && view(f, uid);
}

/** Who won: one tap, once per citizen, final, never in their own argument. */
export async function judge(uid: string, ip: string, id: unknown, pick: unknown): Promise<FightView> {
  if (pick !== "a" && pick !== "b") throw new GameError(400, "Who won?");
  await today(); // a day that is over is settled before anything more is counted
  const { fights, verdicts } = await gameDb();
  const f = isId(id) ? await fights.findOne({ _id: id, ...judgeable }) : null;
  if (!f) throw new GameError(404, "That argument is gone.");
  if (seatOf(f, uid)) throw new GameError(403, "You cannot judge your own argument.");
  await cast(
    verdicts,
    { fightId: f._id },
    { _id: `${f._id}:${uid}`, fightId: f._id, uid, ip, pick, at: now() },
    "You already judged this argument.",
  );
  const after = (await fights.findOneAndUpdate(
    { _id: f._id },
    { $inc: { judged: 1, forA: pick === "a" ? 1 : 0 } },
    { returnDocument: "after" },
  ))!;
  const winner = winnerOf(after);
  if (winner && winner !== after.winner) {
    const t = now();
    // Only if nobody judged in the meantime; whoever did settles it with the newer count.
    await fights.updateOne(
      { _id: f._id, judged: after.judged },
      { $set: { winner, winnerUid: after[winner], loserUid: after[winner === "a" ? "b" : "a"], wonAt: t, touched: t } },
    );
    forgetRace();
  }
  await ensurePlayer(uid);
  await record("judge", uid);
  return view((await fights.findOne({ _id: f._id }))!, uid);
}

/** A majority of at least three. Someone who has won keeps it until a majority says otherwise. */
function winnerOf({ judged, forA, winner }: FightDoc): Seat | undefined {
  if (judged < MIN_JUDGES || forA * 2 === judged) return winner;
  return forA * 2 > judged ? "a" : "b";
}

/** A reaction to an argument, which both of them see with the sender's name. */
export async function react(uid: string, ip: string, id: unknown, emoji: unknown): Promise<void> {
  const known = REACTIONS.find((r) => r === emoji);
  if (!known) throw new GameError(400, "No such reaction.");
  const { fights, reactions } = await gameDb();
  const f = isId(id) ? await fights.findOne({ _id: id, ...judgeable }) : null;
  if (!f) throw new GameError(404, "That argument is gone.");
  if (seatOf(f, uid)) throw new GameError(403, "That is your own argument.");
  await limit(`react:${uid}`, 60);
  await limit(`reacts:${ip}`, 300);
  await ensurePlayer(uid);
  const _id = `${f._id}:${uid}`;
  await reactions
    .updateOne({ _id, emoji: { $ne: known } }, { $set: { fightId: f._id, uid, emoji: known, at: now() } }, { upsert: true })
    .catch((err) => {
      if (!isDuplicate(err)) throw err; // they sent this one already
    });
}

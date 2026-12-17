// What a citizen judges: duels of comebacks, and now and then a finished argument.

import { cast, limit } from "./cast";
import { isDuel, judgeDuel, nextDuels } from "./comebacks";
import { gameDb, isDuplicate, type FightDoc } from "./db";
import { GameError } from "./errors";
import { endSilent, isId, seatOf, view, views } from "./fights";
import { ensurePlayer } from "./players";
import { record } from "./stats";
import { today } from "./throne";
import { now, startOf } from "./time";
import { REACTIONS, type Card, type Seat } from "./types";

export const MIN_JUDGES = 3; // to decide an argument
const BATCH = 6;
const FIGHT_AT = 2; // where an argument comes in a batch

// Both have spoken, and nobody gave up or left.
export const judgeable = { status: "over" as const, end: { $in: ["full" as const, "silence" as const] }, "lines.1": { $exists: true }, hidden: { $ne: true } };

/** The next few cards. Never their own, nor what they judged or reported. `skip` is what their screen already holds. */
export async function nextCards(uid: string | null, skip: string[]): Promise<Card[]> {
  if (!uid) return [];
  await endSilent();
  const { fights, verdicts, reports } = await gameDb();
  const { _id: day } = await today();
  const since = { uid, at: { $gte: startOf(day) } };
  const [duels, judged, reported] = await Promise.all([
    nextDuels(uid, skip, BATCH),
    verdicts.distinct("fightId", since),
    reports.distinct("item", { ...since, kind: "fight" }),
  ]);
  const docs = await fights
    .find({ ...judgeable, day, a: { $ne: uid }, b: { $ne: uid }, _id: { $nin: [...judged, ...reported, ...skip.filter(isId)] } })
    .sort({ judged: 1, endedAt: -1 })
    .limit(1)
    .toArray();
  const cards: Card[] = [...duels];
  cards.splice(FIGHT_AT, 0, ...(await views(docs, uid)));
  return cards;
}

/** One tap, once per citizen, final, never on something of their own. */
export async function judge(uid: string, ip: string, id: unknown, pick: unknown): Promise<Card> {
  if (pick !== "a" && pick !== "b") throw new GameError(400, "Which one?");
  return isDuel(id) ? judgeDuel(uid, ip, id, pick) : judgeFight(uid, ip, id, pick);
}

async function judgeFight(uid: string, ip: string, id: unknown, pick: Seat): Promise<Card> {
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
    await fights.updateOne({ _id: f._id, judged: after.judged }, { $set: { winner, wonAt: t, touched: t } });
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

/** A reaction, seen with the sender's name: to the comeback they picked, or to both who argued. */
export async function react(uid: string, ip: string, id: unknown, emoji: unknown): Promise<void> {
  const known = REACTIONS.find((r) => r === emoji);
  if (!known) throw new GameError(400, "No such reaction.");
  const { comebacks, fights, picks, reactions } = await gameDb();
  let item: string;
  if (isDuel(id)) {
    const picked = await picks.findOne({ _id: `${id}:${uid}` });
    const c = picked && (await comebacks.findOne({ _id: picked.winner, uid: { $type: "string" }, hidden: { $ne: true } }));
    if (!c) throw new GameError(404, "Pick one first.");
    item = c._id;
  } else {
    const f = isId(id) ? await fights.findOne({ _id: id, ...judgeable }) : null;
    if (!f) throw new GameError(404, "That argument is gone.");
    if (seatOf(f, uid)) throw new GameError(403, "That is your own argument.");
    item = f._id;
  }
  await limit(`react:${uid}`, 60);
  await limit(`reacts:${ip}`, 3000);
  await ensurePlayer(uid);
  const _id = `${item}:${uid}`;
  await reactions
    .updateOne({ _id, emoji: { $ne: known } }, { $set: { item, uid, emoji: known, at: now() } }, { upsert: true })
    .catch((err) => {
      if (!isDuplicate(err)) throw err; // they sent this one already
    });
}

// Writes around the day's law. Arguments are in fights.ts, judging.ts and reports.ts.

import { cast } from "./cast";
import { gameDb, isDuplicate } from "./db";
import { GameError } from "./errors";
import { ensurePlayer } from "./players";
import { checkSide } from "./fights";
import { getFight } from "./judging";
import { checkLaw } from "./laws";
import { record } from "./stats";
import { getState } from "./store";
import { enthrone, today } from "./throne";
import { dayAfter, now } from "./time";

/** One tap on today's law: once per citizen, final. */
export async function vote(uid: string, ip: string, input: unknown) {
  const side = checkSide(input);
  const { ballots } = await gameDb();
  const { _id: day, lawUid } = await today();
  if (lawUid === uid) throw new GameError(403, "You cannot vote on your own law.");
  await cast(
    ballots,
    { day },
    { _id: `${day}:${uid}`, day, uid, ip, side, at: now() },
    "You already voted today. Votes are final.",
  );
  await ensurePlayer(uid);
  await record("vote", uid);
  return { state: await getState(uid) };
}

/** The ruler's law for tomorrow, once a day. */
export async function writeLaw(uid: string, input: unknown) {
  const { laws } = await gameDb();
  const { _id: day, rulerUid, rulerName } = await today();
  if (rulerUid !== uid) throw new GameError(403, "Only the ruler can make laws.");
  const text = checkLaw(input);
  try {
    // May replace what a ruler dethroned earlier today had written.
    await laws.replaceOne(
      { _id: dayAfter(day), uid: { $ne: uid } },
      { text, by: rulerName, uid, at: now() },
      { upsert: true },
    );
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "Tomorrow's law is already made.");
    throw err;
  }
  return { state: await getState(uid) };
}

/** A share of an argument, or of today's law when none is named. */
export async function recordShare(ip: string, id: unknown) {
  if (id !== undefined && !(await getFight(id, null))) throw new GameError(404, "That argument is gone.");
  await record("share", `${ip}:${id ?? "law"}`);
  return { ok: true };
}

export async function crown(uid: string) {
  await enthrone(uid);
  return { state: await getState(uid) };
}

/** Admin: takes down a meme from before daily votes. */
export async function deleteMeme(memeId: unknown) {
  const { memes, images, upvotes } = await gameDb();
  if (typeof memeId !== "string" || !/^[a-f0-9]{24}$/.test(memeId)) throw new GameError(404, "No such meme.");
  const { deletedCount } = await memes.deleteOne({ _id: memeId });
  await Promise.all([images.deleteOne({ _id: memeId }), upvotes.deleteMany({ memeId })]);
  if (!deletedCount) throw new GameError(404, "No such meme.");
  return { ok: true };
}

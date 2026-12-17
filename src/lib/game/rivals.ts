// The stack: citizens' rival laws, and palace laws to fill it, judged with one tap.

import { randomBytes } from "node:crypto";
import { cast, limit } from "./cast";
import { gameDb, isDuplicate, type RivalDoc } from "./db";
import { GameError } from "./errors";
import { fillerFor, fillerId } from "./filler";
import { parseLaw } from "./laws";
import { ensurePlayer, people } from "./players";
import { repliesTo } from "./replies";
import { record } from "./stats";
import { textKey } from "./text";
import { today } from "./throne";
import { now, startOf } from "./time";
import { REACTIONS, type LawView, type Side } from "./types";
import { isAbusive } from "./words";

const BATCH = 9;
const isId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
export const checkSide = (side: unknown): Side => {
  if (side !== "obey" && side !== "rebel") throw new GameError(400, "Obey or rebel?");
  return side;
};
export const checkLaw = (input: unknown): string => {
  const text = parseLaw(input);
  if (!text) throw new GameError(400, "A law is one line of 3 to 120 characters.");
  if (isAbusive(text)) throw new GameError(400, "Not even in Memeostan. Try other words.");
  return text;
};

/** A citizen's own law for today's contest. */
export async function writeRival(uid: string, ip: string, input: unknown): Promise<void> {
  const { ballots, rivals } = await gameDb();
  const text = checkLaw(input);
  const { _id: day, rulerUid } = await today();
  if (rulerUid === uid) throw new GameError(403, "You are the ruler. Write tomorrow's law instead.");
  if (!(await ballots.findOne({ _id: `${day}:${uid}` }))) throw new GameError(403, "Vote on today's law first.");
  await limit(`law:${ip}`, 30);
  await ensurePlayer(uid);
  try {
    await rivals.insertOne({
      _id: randomBytes(12).toString("hex"),
      uid, text, at: now(), day, key: textKey(text), judged: 0, obey: 0,
    });
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    if ("key" in ((err as { keyPattern?: object }).keyPattern ?? {})) throw new GameError(409, "Someone already wrote that law today.");
    throw new GameError(409, "You already wrote a law today. Write another one tomorrow.");
  }
  await record("law", uid);
}

/** The day's palace laws, stored the first time anyone needs them. */
async function loadFiller(day: string): Promise<RivalDoc[]> {
  const { rivals } = await gameDb();
  const texts = fillerFor(day);
  const ids = texts.map(fillerId);
  const load = () => rivals.find({ _id: { $in: ids }, hidden: { $ne: true } }).toArray();
  const known = await rivals.countDocuments({ _id: { $in: ids } });
  if (known < ids.length) {
    await rivals.bulkWrite(
      texts.map((text, i) => ({
        updateOne: {
          filter: { _id: ids[i] },
          update: { $setOnInsert: { uid: "palace", text, at: startOf(day), judged: 0, obey: 0 } },
          upsert: true,
        },
      })),
      { ordered: false },
    ).catch((err) => {
      if (!isDuplicate(err)) throw err; // another request stored the same ones
    });
  }
  return load();
}

const SETTLED = 5; // from this many judgments on, we know how a law splits people

/** Those that split people most evenly first, with some luck, so that not everyone sees the same order. */
const bySplit = (laws: RivalDoc[]) =>
  laws
    .map((law) => ({ law, at: (law.judged < SETTLED ? 0.25 : Math.abs(law.obey / law.judged - 0.5)) + 0.1 * Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ law }) => law);

/**
 * The next few laws for this citizen. Citizens' laws: the newest that few have judged take
 * turns with those that split people most. The palace's are spread between them, at most
 * every third. Never their own, never one they judged or reported. `skip` is what their
 * screen already holds.
 */
export async function nextLaws(uid: string | null, skip: string[]): Promise<LawView[]> {
  if (!uid) return [];
  const { rivals, judgments, reports } = await gameDb();
  const { _id: day } = await today();
  const since = { uid, at: { $gte: startOf(day) } };
  const [judged, reported] = await Promise.all([
    judgments.find(since).project<{ lawId: string }>({ lawId: 1 }).toArray(),
    reports.find(since).project<{ item: string }>({ item: 1 }).toArray(),
  ]);
  const done = [...new Set([...skip.filter(isId), ...judged.map((j) => j.lawId), ...reported.map((r) => r.item)])];
  const open = { day, hidden: { $ne: true }, uid: { $ne: uid }, _id: { $nin: done } };

  const [fresh, settled, all] = await Promise.all([
    rivals.find({ ...open, judged: { $lt: SETTLED } }).sort({ at: -1 }).limit(BATCH).toArray(),
    rivals.find({ ...open, judged: { $gte: SETTLED } }).sort({ at: -1 }).limit(200).toArray(),
    loadFiller(day),
  ]);
  const filler = all.filter((law) => !done.includes(law._id));
  // Palace laws last for good, so this one may have been judged on an earlier day.
  const before = await judgments.find({ _id: { $in: filler.map((law) => `${law._id}:${uid}`) } }).toArray();
  const seen = new Set(before.map((j) => j.lawId));

  const known = bySplit(settled);
  const palace = bySplit(filler.filter((law) => !seen.has(law._id)));
  const next: RivalDoc[] = [];
  while (next.length < BATCH) {
    const turns = [[fresh, known, palace], [known, fresh, palace], [palace, fresh, known]][next.length % 3];
    const law = turns.find((laws) => laws.length)?.shift();
    if (!law) break;
    next.push(law);
  }
  return views(next, uid);
}

/** Laws written since then that still need judges: they jump the queue on every open screen. */
export async function freshLaws(uid: string, since: number): Promise<LawView[]> {
  const { rivals, judgments } = await gameDb();
  const { _id: day } = await today();
  const laws = await rivals
    .find({ day, at: { $gt: since }, judged: { $lt: SETTLED }, hidden: { $ne: true }, uid: { $ne: uid } })
    .sort({ at: -1 })
    .limit(5)
    .toArray();
  if (!laws.length) return [];
  const done = await judgments.distinct("lawId", { _id: { $in: laws.map((law) => `${law._id}:${uid}`) } });
  return views(laws.filter((law) => !done.includes(law._id)), uid);
}

async function views(laws: RivalDoc[], uid: string | null): Promise<LawView[]> {
  const [who, replies] = await Promise.all([people(laws.map((l) => l.uid)), repliesTo(laws.map((l) => l._id), uid)]);
  return laws.map((law) => {
    const palace = !law.day;
    const { count = 0, top = null } = replies.get(law._id) ?? {};
    return {
      id: law._id,
      text: law.text,
      ...(palace ? { name: "Palace", face: null } : who(law.uid)),
      palace,
      mine: law.uid === uid,
      side: null,
      judged: law.judged,
      obey: law.obey,
      replies: count,
      top,
      reaction: null,
    };
  });
}

/** A law anyone may still see, or null. */
export async function findLaw(id: unknown): Promise<RivalDoc | null> {
  if (!isId(id)) return null;
  return (await gameDb()).rivals.findOne({ _id: id, hidden: { $ne: true } });
}

export async function getLaw(id: string, uid: string | null): Promise<LawView | null> {
  const law = await findLaw(id);
  if (!law) return null;
  const { judgments, reactions } = await gameDb();
  const _id = `${id}:${uid}`;
  const [[view], judged, reacted] = await Promise.all([views([law], uid), judgments.findOne({ _id }), reactions.findOne({ _id })]);
  return { ...view, side: judged?.side ?? null, reaction: reacted?.emoji ?? null };
}

/** One tap on a law in the stack: once per citizen, final, never your own. Returns it with the count as it is now. */
export async function judge(uid: string, ip: string, lawId: unknown, input: unknown): Promise<LawView | null> {
  const side = checkSide(input);
  const law = await findLaw(lawId);
  if (!law) throw new GameError(404, "That law is gone.");
  if (law.uid === uid) throw new GameError(403, "You cannot judge your own law.");
  const { rivals, judgments } = await gameDb();
  await cast(
    judgments,
    { lawId: law._id },
    { _id: `${law._id}:${uid}`, lawId: law._id, uid, ip, side, at: now() },
    "You already judged this law.",
  );
  await rivals.updateOne({ _id: law._id }, { $inc: { judged: 1, obey: side === "obey" ? 1 : 0 } });
  await ensurePlayer(uid);
  await record("judge", uid);
  return getLaw(law._id, uid);
}

/** A reaction to a citizen's law, which its writer sees with the sender's name. */
export async function react(uid: string, ip: string, lawId: unknown, emoji: unknown): Promise<void> {
  const known = REACTIONS.find((r) => r === emoji);
  if (!known) throw new GameError(400, "No such reaction.");
  const law = await findLaw(lawId);
  if (!law?.day) throw new GameError(404, "That law is gone.");
  if (law.uid === uid) throw new GameError(403, "That is your own law.");
  await limit(`react:${uid}`, 60);
  await limit(`reacts:${ip}`, 300);
  await ensurePlayer(uid);
  const { reactions } = await gameDb();
  const _id = `${law._id}:${uid}`;
  await reactions
    .updateOne({ _id, emoji: { $ne: known } }, { $set: { lawId: law._id, uid, emoji: known, at: now() } }, { upsert: true })
    .catch((err) => {
      if (!isDuplicate(err)) throw err; // they sent this one already
    });
}

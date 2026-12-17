// The stack: citizens' rival laws, and palace laws to fill it, judged with one tap.

import { randomBytes } from "node:crypto";
import { cast, limit } from "./cast";
import { gameDb, isDuplicate, type RivalDoc } from "./db";
import { GameError } from "./errors";
import { fillerFor, fillerId } from "./filler";
import { parseLaw } from "./laws";
import { ensurePlayer, people } from "./players";
import { record } from "./stats";
import { textKey } from "./text";
import { today } from "./throne";
import { now, startOf } from "./time";
import type { LawView, Side } from "./types";
import { isAbusive } from "./words";

const BATCH = 8;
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

const shuffled = <T>(items: T[], weight: (item: T) => number = () => 0) =>
  items.map((item) => ({ item, at: weight(item) })).sort((a, b) => a.at - b.at).map(({ item }) => item);

/**
 * The next few laws for this citizen: citizens' laws first, those with the fewest
 * judgments ahead (with some luck, so that everyone does not see the same order), then
 * the palace's. Never their own, never one they judged or reported. `skip` is what
 * their screen already holds.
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
  const done = new Set([...skip.filter(isId), ...judged.map((j) => j.lawId), ...reported.map((r) => r.item)]);

  const citizens = await rivals
    .find({ day, hidden: { $ne: true }, uid: { $ne: uid }, _id: { $nin: [...done] } })
    .sort({ judged: 1, at: 1 })
    .limit(5 * BATCH)
    .toArray();
  const next = shuffled(citizens, (law) => law.judged + 3 * Math.random()).slice(0, BATCH);
  if (next.length < BATCH) {
    const filler = (await loadFiller(day)).filter((law) => !done.has(law._id));
    // Palace laws last for good, so this one may have been judged on an earlier day.
    const before = await judgments.find({ _id: { $in: filler.map((law) => `${law._id}:${uid}`) } }).toArray();
    const seen = new Set(before.map((j) => j.lawId));
    next.push(...shuffled(filler.filter((law) => !seen.has(law._id)), Math.random).slice(0, BATCH - next.length));
  }
  return views(next, uid);
}

/** Public replies under each law. */
export async function replyCounts(ids: string[]): Promise<Map<string, number>> {
  const { replies } = await gameDb();
  const rows = await replies
    .aggregate<{ _id: string; n: number }>([
      { $match: { lawId: { $in: ids }, hidden: { $ne: true } } },
      { $group: { _id: "$lawId", n: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(rows.map((r) => [r._id, r.n]));
}

async function views(laws: RivalDoc[], uid: string | null, side: Side | null = null): Promise<LawView[]> {
  const [who, replies] = await Promise.all([people(laws.map((l) => l.uid)), replyCounts(laws.map((l) => l._id))]);
  return laws.map((law) => {
    const palace = !law.day;
    return {
      id: law._id,
      text: law.text,
      ...(palace ? { name: "Palace", face: null } : who(law.uid)),
      palace,
      mine: law.uid === uid,
      side,
      judged: law.judged,
      obey: law.obey,
      replies: replies.get(law._id) ?? 0,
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
  const mine = uid ? await (await gameDb()).judgments.findOne({ _id: `${id}:${uid}` }) : null;
  return (await views([law], uid, mine?.side ?? null))[0];
}

/** One tap on a law in the stack: once per citizen, final, never your own. */
export async function judge(uid: string, ip: string, lawId: unknown, input: unknown): Promise<void> {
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
}

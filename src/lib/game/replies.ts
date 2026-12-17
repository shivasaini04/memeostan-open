// Short public replies under a law.

import { randomBytes } from "node:crypto";
import { limit } from "./cast";
import { gameDb, type ReplyDoc } from "./db";
import { GameError } from "./errors";
import { ensurePlayer, people } from "./players";
import { findLaw } from "./rivals";
import { record } from "./stats";
import { cleanText, isBlank } from "./text";
import { now } from "./time";
import type { ReplyView } from "./types";
import { hasSlur } from "./words";

/** How many public replies each law has, and the newest one. */
export async function repliesTo(lawIds: string[], uid: string | null): Promise<Map<string, { count: number; top: ReplyView }>> {
  const { replies } = await gameDb();
  const rows = await replies
    .aggregate<{ _id: string; count: number; top: ReplyDoc }>([
      { $match: { lawId: { $in: lawIds }, hidden: { $ne: true } } },
      { $sort: { lawId: 1, at: 1 } },
      { $group: { _id: "$lawId", count: { $sum: 1 }, top: { $last: "$$ROOT" } } },
    ])
    .toArray();
  const who = await people(rows.map((r) => r.top.uid));
  return new Map(rows.map(({ _id, count, top }) => [_id, { count, top: view(top, who, uid) }]));
}

const view = (r: ReplyDoc, who: Awaited<ReturnType<typeof people>>, uid: string | null): ReplyView => ({
  id: r._id, ...who(r.uid), text: r.text, mine: r.uid === uid,
});

export async function getReplies(lawId: unknown, uid: string | null): Promise<ReplyView[]> {
  const law = await findLaw(lawId);
  if (!law) throw new GameError(404, "That law is gone.");
  const { replies } = await gameDb();
  // The latest 50, shown oldest first.
  const docs = await replies.find({ lawId: law._id, hidden: { $ne: true } }).sort({ at: -1, _id: -1 }).limit(50).toArray();
  const who = await people(docs.map((r) => r.uid));
  return docs.reverse().map((r) => view(r, who, uid));
}

export async function reply(uid: string, ip: string, lawId: unknown, input: unknown): Promise<ReplyView[]> {
  const text = typeof input === "string" ? cleanText(input) : "";
  if (isBlank(text) || [...text].length > 140) throw new GameError(400, "A reply is 1 to 140 characters.");
  if (hasSlur(text)) throw new GameError(400, "No slurs in Memeostan.");
  const law = await findLaw(lawId);
  if (!law) throw new GameError(404, "That law is gone.");
  await limit(`reply:${uid}`, 5);
  await limit(`replies:${ip}`, 30);
  const { replies } = await gameDb();
  await ensurePlayer(uid);
  await replies.insertOne({ _id: randomBytes(12).toString("hex"), lawId: law._id, uid, text, at: now() });
  await record("reply", uid);
  return getReplies(law._id, uid);
}

// Short public replies under a law.

import { randomBytes } from "node:crypto";
import { limit } from "./cast";
import { gameDb } from "./db";
import { GameError } from "./errors";
import { ensurePlayer, people } from "./players";
import { findLaw } from "./rivals";
import { record } from "./stats";
import { cleanText, isBlank } from "./text";
import { now } from "./time";
import type { ReplyView } from "./types";
import { hasSlur } from "./words";

export async function getReplies(lawId: unknown, uid: string | null): Promise<ReplyView[]> {
  const law = await findLaw(lawId);
  if (!law) throw new GameError(404, "That law is gone.");
  const { replies } = await gameDb();
  // The latest 50, shown oldest first.
  const docs = await replies.find({ lawId: law._id, hidden: { $ne: true } }).sort({ at: -1, _id: -1 }).limit(50).toArray();
  const who = await people(docs.map((r) => r.uid));
  return docs.reverse().map((r) => ({ id: r._id, ...who(r.uid), text: r.text, mine: r.uid === uid }));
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

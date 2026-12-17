// What just happened to a citizen's law, or under a law they replied to. Nothing is
// stored for this: it is read from the judgments, reactions and replies themselves,
// each by an index, so it is cheap to ask every few seconds.

import { createHash } from "node:crypto";
import { gameDb } from "./db";
import { people } from "./players";
import { freshLaws } from "./rivals";
import { DAY_MS, now } from "./time";
import type { News, NewsItem } from "./types";

// Two requests can store things out of order, so each call looks back a little
// further than asked. The screen drops what it has already shown.
const OVERLAP_MS = 3000;
const MAX = 500;

export async function news(uid: string | null, sinceInput: unknown): Promise<News> {
  const t = now();
  const asked = Number(sinceInput) || t;
  const since = Math.max(Math.min(asked, t) - OVERLAP_MS, t - 2 * DAY_MS);
  if (!uid) return { now: t, items: [], fresh: [] };

  const { rivals, judgments, reactions, replies } = await gameDb();
  const recent = { $gte: t - 2 * DAY_MS };
  const [own, answered, fresh] = await Promise.all([
    rivals.find({ uid, at: recent, hidden: { $ne: true } }).sort({ at: -1 }).limit(3).toArray(),
    replies.find({ uid, at: recent }).sort({ at: -1 }).limit(100).project<{ lawId: string; at: number }>({ lawId: 1, at: 1 }).toArray(),
    freshLaws(uid, since),
  ]);
  const mine = own.map((law) => law._id);
  const threads = new Map(answered.map((r) => [r.lawId, r.at])); // the earliest of theirs in each
  if (!mine.length && !threads.size) return { now: t, items: [], fresh };

  const after = { $gt: since };
  const [judged, reacted, replied] = await Promise.all([
    judgments.find({ lawId: { $in: mine }, at: after }).sort({ at: 1 }).limit(MAX).toArray(),
    reactions.find({ lawId: { $in: mine }, at: after }).sort({ at: 1 }).limit(MAX).toArray(),
    replies
      .find({ lawId: { $in: [...new Set([...mine, ...threads.keys()])] }, at: after, uid: { $ne: uid }, hidden: { $ne: true } })
      .sort({ at: 1 })
      .limit(MAX)
      .toArray(),
  ]);
  const others = replied.filter((r) => mine.includes(r.lawId) || r.at > threads.get(r.lawId)!);
  if (!judged.length && !reacted.length && !others.length) return { now: t, items: [], fresh };

  const [who, laws] = await Promise.all([
    people([...reacted, ...others].map((r) => r.uid)),
    rivals.find({ _id: { $in: others.map((r) => r.lawId) }, hidden: { $ne: true } }).toArray(),
  ]);
  const texts = new Map([...own, ...laws].map((law) => [law._id, law.text]));
  const law = (id: string) => ({ id, text: texts.get(id) ?? "", mine: mine.includes(id) });
  const items: (NewsItem & { at: number })[] = [
    // The record's id holds the judge's cookie, so it must not leave the server.
    ...judged.map((j) => ({ at: j.at, id: digest(j._id), kind: "verdict" as const, law: law(j.lawId), side: j.side })),
    ...reacted.map((r) => ({ at: r.at, id: digest(`${r._id}:${r.at}`), kind: "reaction" as const, law: law(r.lawId), who: who(r.uid), emoji: r.emoji })),
    ...others.filter((r) => texts.has(r.lawId)).map((r) => ({ at: r.at, id: r._id, kind: "reply" as const, law: law(r.lawId), who: who(r.uid), text: r.text })),
  ];
  return { now: t, items: items.sort((a, b) => a.at - b.at).map(({ at: _, ...item }) => item), fresh };
}

const digest = (id: string) => createHash("sha256").update(`news:${id}`).digest("hex").slice(0, 16);

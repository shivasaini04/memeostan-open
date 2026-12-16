// Reads. Writes live in actions.ts.

import { gameDb, type LawDoc, type MemeDoc, type ReignDoc } from "./db";
import { palaceLaw } from "./laws";
import { headlines } from "./news";
import { postOfficials } from "./officials";
import { CROWN_ORDER, currentReign, revoltVotes, tally } from "./reign";
import { DAY_MS, dayOf, nextMidnight, now, weekStart } from "./time";
import type { GameState, Law, MemeView } from "./types";

const fromDoc = ({ _id, text, by }: LawDoc): Law => ({ day: _id, text: text!, by });

const view = (m: MemeDoc, uid: string | null, voted: boolean, reign: ReignDoc | null): MemeView => ({
  id: m._id,
  author: m.author,
  caption: m.caption,
  imageUrl: m.hasImage ? `/api/meme/${m._id}/image` : null,
  createdAt: m.createdAt,
  upvotes: m.upvotes,
  side: m.verdict === "GUILTY" ? "REBEL" : "LOYAL",
  law: m.law,
  official: !!m.official,
  mine: m.uid === uid,
  voted,
  // The same memes the tug-of-war counts.
  weakens: !!reign && m.verdict === "GUILTY" && !m.official && m.reignId === reign._id && m.uid !== reign.rulerUid,
});

const isMemeId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const t = now();
  const today = dayOf(t);
  const tomorrow = dayOf(t + DAY_MS);
  const decrees = await db.laws.find({ _id: { $in: [today, tomorrow] }, text: { $exists: true } }).toArray();
  const todays = decrees.find((l) => l._id === today);
  const tomorrows = decrees.find((l) => l._id === tomorrow);
  const law = todays ? fromDoc(todays) : palaceLaw(today);
  await postOfficials(law.text, t); // before the feed is read
  const [{ reign, loyal, rebel }, player, memes, race] = await Promise.all([
    currentReign(),
    uid ? db.players.findOne({ _id: uid }) : null,
    db.memes.find({ createdAt: { $gte: nextMidnight(t) - DAY_MS } }).sort({ createdAt: -1, _id: -1 }).limit(50).toArray(),
    // Official memes never gain crown votes.
    db.memes.find({ week: weekStart(t), crownVotes: { $gte: 1 } }).sort(CROWN_ORDER).limit(3).toArray(),
  ]);
  const votes = uid
    ? await db.votes.find({ uid, memeId: { $in: memes.map((m) => m._id) } }).toArray()
    : [];
  const voted = new Set(votes.map((v) => v.memeId));
  // With no ruler to fight, show how today is splitting.
  const sides = reign ? { loyal, rebel } : await tally({ createdAt: { $gte: nextMidnight(t) - DAY_MS } });
  let flagMemeId = reign?.flagMemeId ?? null;
  if (reign?.via === "founding" && !flagMemeId) {
    // The founder has no winning meme: fly their latest picture.
    const latest = await db.memes.findOne({ uid: reign.rulerUid!, hasImage: true }, { sort: { createdAt: -1, _id: -1 } });
    flagMemeId = latest?._id ?? null;
  }
  const brink = !!reign && revoltVotes() - (rebel - loyal) === 1;
  const news = await headlines({ reign, brink, law, tomorrow: tomorrows });
  const alive = player?.lastPostDay === today || player?.lastPostDay === dayOf(t - DAY_MS);

  return {
    now: t,
    nextLawAt: nextMidnight(t),
    me: player
      ? { name: player.name, isRuler: reign?.rulerUid === uid, streak: alive ? (player.streak ?? 0) : 0 }
      : null,
    reign: reign
      ? {
          id: reign._id,
          rulerName: reign.rulerName,
          startedAt: reign.startedAt,
          endsAt: reign.endsAt,
          flagMemeId,
          via: reign.via,
        }
      : null,
    law,
    nextLaw: tomorrows ? fromDoc(tomorrows) : null,
    sides: { ...sides, needed: revoltVotes() },
    news,
    memes: memes.map((m) => view(m, uid, voted.has(m._id), reign)),
    race: race.map((m) => ({ id: m._id, author: m.author, caption: m.caption, votes: m.crownVotes })),
  };
}

export async function getMeme(id: string, uid: string | null = null): Promise<MemeView | null> {
  if (!isMemeId(id)) return null;
  const db = await gameDb();
  const meme = await db.memes.findOne({ _id: id });
  if (!meme) return null;
  const voted = !!uid && !!(await db.votes.findOne({ memeId: id, uid }));
  return view(meme, uid, voted, (await currentReign()).reign);
}

export async function getMemeImage(id: string): Promise<{ data: Buffer; type: string } | null> {
  if (!isMemeId(id)) return null;
  const image = await (await gameDb()).images.findOne({ _id: id });
  return image ? { data: Buffer.from(image.data.buffer), type: image.type } : null;
}

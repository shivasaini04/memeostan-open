// Reads. Writes live in actions.ts.

import { gameDb, type MemeDoc } from "./db";
import { history, yesterday } from "./news";
import { postOfficials } from "./officials";
import { atStake, count, percent, ruleDay, today } from "./throne";
import { DAY_MS, dayAfter, now, startOf } from "./time";
import type { GameState, MemeView } from "./types";

const SHOW_TOTAL_FROM = 20;

const view = (m: MemeDoc, uid: string | null, voted: boolean): MemeView => ({
  id: m._id,
  author: m.author,
  caption: m.caption,
  imageUrl: m.hasImage ? `/api/meme/${m._id}/image` : null,
  createdAt: m.createdAt,
  upvotes: m.upvotes,
  side: m.verdict === "GUILTY" ? "rebel" : "obey",
  law: m.law,
  official: !!m.official,
  mine: m.uid === uid,
  voted,
});

const isMemeId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const d = await today();
  const midnight = startOf(d._id);
  await postOfficials(d.law, d._id); // before the feed is read
  const [player, ballot, written, past, memes] = await Promise.all([
    uid ? db.players.findOne({ _id: uid }) : null,
    uid ? db.ballots.findOne({ _id: `${d._id}:${uid}` }) : null,
    d.rulerUid ? db.laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
    history(),
    db.memes.find({ createdAt: { $gte: midnight } }).sort({ createdAt: -1, _id: -1 }).limit(50).toArray(),
  ]);
  const upvotes = uid ? await db.upvotes.find({ uid, memeId: { $in: memes.map((m) => m._id) } }).toArray() : [];
  const voted = new Set(upvotes.map((v) => v.memeId));

  const isRuler = !!uid && d.rulerUid === uid;
  const wroteLaw = !!uid && d.lawUid === uid;
  let split: GameState["split"] = null;
  if (ballot || wroteLaw) {
    const votes = await count(d._id);
    const total = votes.obey + votes.rebel;
    split = { ...percent(votes), total: total >= SHOW_TOTAL_FROM ? total : null };
  }

  const mustWrite = !!d.rulerUid && !written?.text && !d.partial;
  const inDraw = !!ballot && !isRuler && (!d.rulerUid || atStake(d) || mustWrite);

  return {
    now: now(),
    nextLawAt: midnight + DAY_MS,
    law: { day: d._id, text: d.law, by: d.lawBy },
    ruler: d.rulerUid ? { name: d.rulerName, day: ruleDay(d), atStake: atStake(d), mustWrite } : null,
    me: player ? { name: player.name, isRuler, wroteLaw, vote: ballot?.side ?? null, inDraw } : null,
    split,
    nextLaw: isRuler ? (written?.text ?? null) : null,
    yesterday: player && player.createdAt < midnight ? yesterday(d, uid) : null,
    history: past,
    memes: memes.map((m) => view(m, uid, voted.has(m._id))),
  };
}

export async function getMeme(id: string, uid: string | null = null): Promise<MemeView | null> {
  if (!isMemeId(id)) return null;
  const db = await gameDb();
  const meme = await db.memes.findOne({ _id: id });
  if (!meme) return null;
  return view(meme, uid, !!uid && !!(await db.upvotes.findOne({ memeId: id, uid })));
}

export async function getMemeImage(id: string): Promise<{ data: Buffer; type: string } | null> {
  if (!isMemeId(id)) return null;
  const image = await (await gameDb()).images.findOne({ _id: id });
  return image ? { data: Buffer.from(image.data.buffer), type: image.type } : null;
}

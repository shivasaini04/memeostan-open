// The state of the main screen. Writes live in actions.ts.

import { gameDb, type RivalDoc } from "./db";
import { history, yesterday } from "./news";
import { people } from "./players";
import { repliesTo } from "./replies";
import { percent } from "./score";
import { atStake, count, inLine, ruleDay, today } from "./throne";
import { DAY_MS, dayAfter, dayOf, now, startOf } from "./time";
import type { GameState } from "./types";

const SHOW_TOTAL_FROM = 20;

/** How the viewer's law of the day is doing. */
async function myLaw(own: RivalDoc, rulerUid: string | null): Promise<GameState["myLaw"]> {
  const { reactions } = await gameDb();
  const [replies, line, sent] = await Promise.all([
    repliesTo([own._id], own.uid),
    inLine(own.day!, rulerUid),
    reactions.find({ lawId: own._id }).sort({ at: -1 }).limit(8).toArray(),
  ]);
  const who = await people(sent.map((r) => r.uid));
  return {
    id: own._id,
    text: own.text,
    judged: own.judged,
    obey: own.obey,
    replies: replies.get(own._id)?.count ?? 0,
    reactions: sent.map((r) => ({ name: who(r.uid).name, emoji: r.emoji })),
    place: line.findIndex((law) => law._id === own._id) + 1 || null,
    hidden: !!own.hidden,
  };
}

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const d = await today();
  const midnight = startOf(d._id);
  const [player, ballot, own, written, past, judged, who] = await Promise.all([
    uid ? db.players.findOne({ _id: uid }) : null,
    uid ? db.ballots.findOne({ _id: `${d._id}:${uid}` }) : null,
    uid ? db.rivals.findOne({ uid, day: d._id }) : null,
    d.rulerUid ? db.laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
    history(),
    uid ? db.judgments.countDocuments({ uid, at: { $gte: midnight } }, { limit: 3 }) : 0,
    people([d.rulerUid, d.lawUid, uid]),
  ]);

  const isRuler = !!uid && d.rulerUid === uid;
  const wroteLaw = !!uid && d.lawUid === uid;
  let split: GameState["split"] = null;
  if (ballot || wroteLaw) {
    const votes = await count(d._id);
    const total = votes.obey + votes.rebel;
    split = { ...percent(votes), total: total >= SHOW_TOTAL_FROM ? total : null };
  }

  const author = d.lawUid ? who(d.lawUid, d.lawBy ?? undefined) : null;
  const back = player && player.createdAt < midnight;
  return {
    now: now(),
    nextLawAt: midnight + DAY_MS,
    law: { day: d._id, text: d.law, by: author?.name ?? d.lawBy, face: author?.face ?? null, mine: wroteLaw },
    ruler: d.rulerUid
      ? { ...who(d.rulerUid, d.rulerName), day: ruleDay(d), atStake: atStake(d), mustWrite: !written?.text && !d.partial }
      : null,
    me: player ? { ...who(player._id), isRuler, vote: ballot?.side ?? null, judged } : null,
    split,
    myLaw: own && (await myLaw(own, d.rulerUid)),
    nextLaw: isRuler ? (written?.text ?? null) : null,
    yesterday: back ? yesterday(d, uid, await db.rivals.findOne({ uid: uid!, day: dayOf(midnight - DAY_MS) })) : null,
    history: past,
  };
}

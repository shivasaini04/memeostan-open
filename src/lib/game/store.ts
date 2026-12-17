// The state of the main screen. Writes live in actions.ts.

import { gameDb } from "./db";
import { history, yesterday } from "./news";
import { people } from "./players";
import { replyCounts } from "./rivals";
import { liked, percent } from "./score";
import { atStake, count, ruleDay, today } from "./throne";
import { DAY_MS, dayAfter, dayOf, now, startOf } from "./time";
import type { GameState } from "./types";

const SHOW_TOTAL_FROM = 20;

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const d = await today();
  const midnight = startOf(d._id);
  const [player, ballot, own, written, past, who] = await Promise.all([
    uid ? db.players.findOne({ _id: uid }) : null,
    uid ? db.ballots.findOne({ _id: `${d._id}:${uid}` }) : null,
    uid ? db.rivals.findOne({ uid, day: d._id }) : null,
    d.rulerUid ? db.laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
    history(),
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
    me: player ? { ...who(player._id), isRuler, vote: ballot?.side ?? null } : null,
    split,
    myLaw: own && {
      id: own._id,
      text: own.text,
      judged: own.judged,
      percent: liked(own),
      replies: (await replyCounts([own._id])).get(own._id) ?? 0,
      hidden: !!own.hidden,
    },
    nextLaw: isRuler ? (written?.text ?? null) : null,
    yesterday: back ? yesterday(d, uid, await db.rivals.findOne({ uid: uid!, day: dayOf(midnight - DAY_MS) })) : null,
    history: past,
  };
}

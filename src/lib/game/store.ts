// The state of the main screen.

import { gameDb } from "./db";
import { endSilent, ownFights } from "./fights";
import { history, yesterday } from "./news";
import { percent } from "./score";
import { currentRace, nextTitle, persons, ranking } from "./standings";
import { atStake, count, ruleDay, today } from "./throne";
import { DAY_MS, dayAfter, dayOf, now, startOf } from "./time";
import type { GameState } from "./types";

const SHOW_TOTAL_FROM = 20;

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const d = await today();
  const midnight = startOf(d._id);
  if (uid) await endSilent();
  const [player, ballot, written, past, race, fights] = await Promise.all([
    uid ? db.players.findOne({ _id: uid }) : null,
    uid ? db.ballots.findOne({ _id: `${d._id}:${uid}` }) : null,
    d.rulerUid ? db.laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
    history(),
    currentRace(),
    uid ? ownFights(uid, d._id) : [],
  ]);
  const who = await persons([d.rulerUid, d.lawUid, uid, race.heir?.uid]);
  const shown = (id: string, stored?: string) => {
    const { name, face } = who(id, stored);
    return { name, face };
  };

  const isRuler = !!uid && d.rulerUid === uid;
  const wroteLaw = !!uid && d.lawUid === uid;
  let split: GameState["split"] = null;
  if (ballot || wroteLaw) {
    const votes = await count(d._id);
    const total = votes.obey + votes.rebel;
    split = { ...percent(votes), total: total >= SHOW_TOTAL_FROM ? total : null };
  }

  const author = d.lawUid ? shown(d.lawUid, d.lawBy ?? undefined) : null;
  const wins = race.wins.get(uid ?? "") ?? 0;
  const back = !!player && player.createdAt < midnight;
  const before = back && d.last ? (await ranking(dayOf(midnight - DAY_MS))).find((s) => s.uid === uid) : null;
  return {
    now: now(),
    nextLawAt: midnight + DAY_MS,
    law: { day: d._id, text: d.law, by: author?.name ?? d.lawBy, face: author?.face ?? null, mine: wroteLaw },
    ruler: d.rulerUid
      ? { ...shown(d.rulerUid, d.rulerName), day: ruleDay(d), atStake: atStake(d), mustWrite: !written?.text && !d.partial }
      : null,
    me: player
      ? { ...shown(player._id), title: who(player._id).title, isRuler, vote: ballot?.side ?? null, wins, up: nextTitle(wins) }
      : null,
    split,
    fights,
    heir: race.heir && { name: shown(race.heir.uid).name, wins: race.heir.wins, mine: race.heir.uid === uid },
    nextLaw: isRuler ? (written?.text ?? null) : null,
    yesterday: back ? yesterday(d, uid, before?.wins ?? 0) : null,
    history: past,
  };
}

// The state of the main screen.

import { isJudged, lawViews } from "./comebacks";
import { gameDb } from "./db";
import { endSilent, ownFight } from "./fights";
import { history, yesterday } from "./news";
import { percent } from "./score";
import { shared } from "./shared";
import { currentRace, nextTitle, persons, standings } from "./standings";
import { atStake, count, ruleDay, today } from "./throne";
import { DAY_MS, dayAfter, dayOf, now, startOf } from "./time";
import type { GameState } from "./types";

const SHOW_TOTAL_FROM = 20;

export async function getState(uid: string | null): Promise<GameState> {
  const db = await gameDb();
  const d = await today();
  const midnight = startOf(d._id);
  if (uid) await endSilent();
  const [player, ballot, written, past, race, fight, laws, judging] = await Promise.all([
    uid ? db.players.findOne({ _id: uid }) : null,
    uid ? db.ballots.findOne({ _id: `${d._id}:${uid}` }) : null,
    d.rulerUid ? db.laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
    shared("history", 10_000, history),
    currentRace(),
    uid ? ownFight(uid) : null,
    lawViews(d, uid),
    isJudged(uid),
  ]);
  const who = await persons([d.rulerUid, d.lawUid, uid, race.heir?.uid]);
  const shown = (id: string, stored?: string) => {
    const { name, face } = who(id, stored);
    return { name, face };
  };

  const isRuler = !!uid && d.rulerUid === uid;
  const wroteLaw = !!uid && d.lawUid === uid;
  let split: GameState["split"] = null;
  let first = false;
  if (ballot || wroteLaw) {
    const votes = await shared(`count:${d._id}`, 1000, () => count(d._id));
    const total = votes.obey + votes.rebel;
    split = { ...percent(votes), total: total >= SHOW_TOTAL_FROM ? total : null };
    first = !!ballot && total === 1;
  }

  const author = d.lawUid ? shown(d.lawUid, d.lawBy ?? undefined) : null;
  const points = race.points.get(uid ?? "") ?? 0;
  const rank = race.ranks.get(uid ?? "");
  const back = !!player && player.createdAt < midnight;
  const last = back && d.last ? await db.throne.findOne({ _id: dayOf(midnight - DAY_MS) }) : null;
  const before = last && (await standings(last)).ranked.find((s) => s.uid === uid);
  return {
    now: now(),
    nextLawAt: midnight + DAY_MS,
    law: { day: d._id, text: d.law, by: author?.name ?? d.lawBy, face: author?.face ?? null, mine: wroteLaw },
    ruler: d.rulerUid
      ? { ...shown(d.rulerUid, d.rulerName), day: ruleDay(d), atStake: atStake(d), mustWrite: !written?.text && !d.partial }
      : null,
    me: player
      ? { ...shown(player._id), title: who(player._id).title, isRuler, vote: ballot?.side ?? null, points: Math.floor(points), up: nextTitle(points),
          rank: rank ? { place: rank.place, side: rank.side, comeback: rank.comeback } : null }
      : null,
    split,
    first,
    laws,
    judging,
    fight,
    heir: race.heir && { name: shown(race.heir.uid).name, if: race.heir.if, mine: race.heir.uid === uid },
    nextLaw: isRuler ? (written?.text ?? null) : null,
    yesterday: back ? yesterday(d, uid, before ?? null) : null,
    history: past,
  };
}

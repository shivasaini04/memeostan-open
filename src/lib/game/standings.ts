// Arguments won today: titles, and the race for the throne.

import { gameDb, type ThroneDoc } from "./db";
import { people } from "./players";
import { today } from "./throne";
import { TITLES, type Person, type Title } from "./types";

export interface Standing {
  uid: string;
  wins: number; // one per opponent
  share: number; // of all judges' votes in their arguments
  at: number; // when they got their last win
}

const WINS_FOR = [0, 1, 2, 4]; // for each of TITLES

/**
 * Everyone who won an argument on this day, the best first: most wins, then the higher
 * share of the judges, then who got there earliest.
 */
export async function ranking(day: string): Promise<Standing[]> {
  const { fights } = await gameDb();
  const docs = await fights
    .find({ day, status: "over", hidden: { $ne: true } })
    .project<{ a: string; b?: string; judged: number; forA: number; winnerUid?: string; loserUid?: string; wonAt?: number }>({
      a: 1, b: 1, judged: 1, forA: 1, winnerUid: 1, loserUid: 1, wonAt: 1,
    })
    .toArray();
  const beaten = new Map<string, Map<string, number>>(); // winner -> loser -> when first
  const votes = new Map<string, { got: number; all: number }>();
  for (const f of docs) {
    for (const [uid, got] of [[f.a, f.forA], [f.b, f.judged - f.forA]] as const) {
      if (!uid) continue;
      const v = votes.get(uid) ?? { got: 0, all: 0 };
      votes.set(uid, { got: v.got + got, all: v.all + f.judged });
    }
    if (!f.winnerUid || !f.loserUid) continue;
    const losers = beaten.get(f.winnerUid) ?? new Map<string, number>();
    losers.set(f.loserUid, Math.min(f.wonAt!, losers.get(f.loserUid) ?? Infinity));
    beaten.set(f.winnerUid, losers);
  }
  return [...beaten]
    .map(([uid, losers]) => {
      const { got, all } = votes.get(uid)!;
      return { uid, wins: losers.size, share: all ? got / all : 0, at: Math.max(...losers.values()) };
    })
    .sort((x, y) => y.wins - x.wins || y.share - x.share || x.at - y.at);
}

/**
 * Who would take the throne of this day: the best rebel, or with `all` the best voter.
 * Never the ruler who loses it.
 */
export async function leader(d: ThroneDoc, all: boolean, ranked: Standing[]): Promise<Standing | null> {
  const { ballots } = await gameDb();
  const able = await ballots
    .find({ _id: { $in: ranked.map((s) => `${d._id}:${s.uid}`) }, ...(all ? {} : { side: "rebel" as const }) })
    .toArray();
  const uids = new Set(able.map((v) => v.uid));
  return ranked.find((s) => uids.has(s.uid) && s.uid !== d.rulerUid) ?? null;
}

interface Race { day: string; ruler: string | null; until: number; wins: Map<string, number>; heir: Standing | null }
let race: Race | null = null;
const KEEP_MS = 2000;

/** Every open screen asks for titles, so they are kept for a moment, until someone wins. */
export async function currentRace(): Promise<Race> {
  const d = await today();
  if (race && race.day === d._id && race.ruler === d.rulerUid && race.until > Date.now()) return race;
  const ranked = await ranking(d._id);
  race = {
    day: d._id,
    ruler: d.rulerUid,
    until: Date.now() + KEEP_MS,
    wins: new Map(ranked.map((s) => [s.uid, s.wins])),
    heir: await leader(d, !d.rulerUid, ranked),
  };
  return race;
}
export const forgetRace = () => void (race = null);

const rankOf = (wins: number) => WINS_FOR.findLastIndex((n) => wins >= n);

/** The next title and how many wins it takes. */
export function nextTitle(wins: number): { wins: number; title: Title } | null {
  const next = rankOf(wins) + 1;
  return next < TITLES.length ? { wins: WINS_FOR[next] - wins, title: TITLES[next] } : null;
}

/** Names, faces and titles as they are now. */
export async function persons(uids: (string | null | undefined)[]): Promise<(uid: string, stored?: string) => Person & { seen: number }> {
  const [who, { wins, heir, ruler }] = await Promise.all([people(uids), currentRace()]);
  return (uid, stored) => ({
    ...who(uid, stored),
    title: uid === ruler ? "Ruler" : uid === heir?.uid ? "Heir to the throne" : TITLES[rankOf(wins.get(uid) ?? 0)],
  });
}

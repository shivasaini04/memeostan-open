// Who is funny today: points, titles, ranks, and who would take the throne.

import { gameDb, type ThroneDoc } from "./db";
import { people } from "./players";
import { funny, pointsOf } from "./score";
import { atStake, today } from "./throne";
import { dayAfter } from "./time";
import { RANK_FROM, TITLES, type GameState, type Person, type Rank, type Side, type Title } from "./types";

export interface Standing extends Rank {
  uid: string;
  score: number;
  at: number;
}

const POINTS_FOR = [0, 3, 10, 25]; // for each of TITLES

/** Points of everyone on this day, and the ranking by each citizen's best comeback. */
export async function standings(d: ThroneDoc): Promise<{ points: Map<string, number>; ranked: Standing[] }> {
  const { comebacks, ballots } = await gameDb();
  const docs = await comebacks.find({ day: d._id, uid: { $type: "string" }, n: { $gt: 0 }, hidden: { $ne: true } }).toArray();
  const points = new Map<string, number>();
  const best = new Map<string, { uid: string; comeback: string; score: number; at: number }>();
  for (const c of docs) {
    const uid = c.uid!;
    points.set(uid, (points.get(uid) ?? 0) + pointsOf(c));
    const score = funny(c);
    if (c.n >= RANK_FROM && score > (best.get(uid)?.score ?? 0)) best.set(uid, { uid, comeback: c._id, score, at: c.at });
  }
  const votes = await ballots.find({ _id: { $in: [...best.keys()].map((uid) => `${d._id}:${uid}`) } }).toArray();
  const sides = new Map(votes.map((v) => [v.uid, v.side]));
  if (d.lawUid) sides.set(d.lawUid, "obey");
  const places: Record<Side, number> = { obey: 0, rebel: 0 };
  const ranked = [...best.values()]
    .sort((x, y) => y.score - x.score || x.at - y.at)
    .flatMap((b) => {
      const side = sides.get(b.uid);
      return side ? [{ ...b, side, place: ++places[side] }] : [];
    });
  return { points, ranked };
}

/** Who takes the throne: the funniest rebel, or with `all` the funniest voter. Never the ruler who loses it. */
export const leader = (d: ThroneDoc, ranked: Standing[], all: boolean): Standing | null =>
  ranked.find((s) => s.uid !== d.rulerUid && (all || s.side === "rebel")) ?? null;

interface Race {
  day: string;
  ruler: string | null;
  until: number;
  points: Map<string, number>;
  ranks: Map<string, Standing>;
  heir: { uid: string; if: NonNullable<GameState["heir"]>["if"] } | null;
}
let race: Race | null = null;
const KEEP_MS = 2000;

/** Every open screen asks for titles, so they are kept for a moment. */
export async function currentRace(): Promise<Race> {
  const d = await today();
  if (race && race.day === d._id && race.ruler === d.rulerUid && race.until > Date.now()) return race;
  const { laws } = await gameDb();
  const [{ points, ranked }, written] = await Promise.all([
    standings(d),
    d.rulerUid ? laws.findOne({ _id: dayAfter(d._id), uid: d.rulerUid }) : null,
  ]);
  const why = !d.rulerUid ? "empty" : atStake(d) ? "rebels win" : !written?.text && !d.partial ? "no law" : null;
  const next = why && leader(d, ranked, why !== "rebels win");
  race = {
    day: d._id,
    ruler: d.rulerUid,
    until: Date.now() + KEEP_MS,
    points,
    ranks: new Map(ranked.map((s) => [s.uid, s])),
    heir: next ? { uid: next.uid, if: why } : null,
  };
  return race;
}
export const forgetRace = () => void (race = null);

const level = (points: number) => POINTS_FOR.findLastIndex((n) => points >= n);

/** The next title and how many points it takes. */
export function nextTitle(points: number): { points: number; title: Title } | null {
  const next = level(points) + 1;
  return next < TITLES.length ? { points: Math.ceil(POINTS_FOR[next] - points), title: TITLES[next] } : null;
}

/** Names, faces and titles as they are now. */
export async function persons(uids: (string | null | undefined)[]): Promise<(uid: string, stored?: string) => Person> {
  const [who, { points, heir, ruler }] = await Promise.all([people(uids), currentRace()]);
  return (uid, stored) => ({
    ...who(uid, stored),
    title: uid === ruler ? "Ruler" : uid === heir?.uid ? "Heir to the throne" : TITLES[level(points.get(uid) ?? 0)],
  });
}

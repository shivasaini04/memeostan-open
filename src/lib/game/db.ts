// The g_ collections and the indexes that keep concurrent requests honest.

import type { Binary, Db } from "mongodb";
import { connectToDatabase } from "../mongodb";
import type { Reaction, Seat, Side } from "./types";

export interface PlayerDoc {
  _id: string; // the cookie uid; never sent to other players
  name: string;
  createdAt: number;
  face?: string; // only if they picked one; see faceOf()
  seen?: number; // when their screen last asked for news
}
/** From when Memeostan ran on memes. Only read, so that their links still open. */
export interface MemeDoc {
  _id: string;
  uid: string;
  author: string;
  caption: string;
  createdAt: number;
  upvotes: number;
  // The author's side under its old names: COMPLIED = obey, GUILTY = rebel.
  verdict: "COMPLIED" | "GUILTY";
  law: string;
  hasImage: boolean;
  official?: boolean; // starter meme from a character
}
export interface ImageDoc { _id: string; data: Binary; type: string }
/** One vote on a day's law. */
export interface BallotDoc {
  _id: string; // `${day}:${uid}`: one per player per day
  day: string;
  uid: string;
  ip: string;
  slot: number; // unique per day and IP, which caps the votes from one network; see cast.ts
  side: Side;
  at: number;
}
/** One answer to the line of the other side: from a citizen, or from the palace jester. */
export interface ComebackDoc {
  _id: string;
  day: string;
  law: string; // the text
  side: Side; // of the writer
  line: string; // what it answers
  lineUid: string | null; // the ruler who wrote that; null = the palace
  uid: string | null; // null = the palace jester
  text: string;
  at: number;
  // Verdicts. Those against the jester are apart, because they count half.
  won: number;
  lost: number;
  jesterWon: number;
  jesterLost: number;
  n: number; // all of them
  helped: number; // duels its writer judged since
  frontAt?: number; // when that brought it to the front
  hidden?: boolean; // by reports or an admin: shown nowhere, counts for nothing
  deleted?: boolean; // by an admin, for good; the text is gone
  cleared?: boolean; // restored by an admin: reports no longer hide it
}
/** Two comebacks to the same line, once somebody has judged them. */
export interface DuelDoc {
  _id: string; // both comeback ids, sorted, with a dash
  day: string;
  judged: number;
  forA: number;
}
/** Which of the two is funnier, says one citizen. */
export interface PickDoc {
  _id: string; // `${duel}:${uid}`
  duel: string;
  uid: string;
  ip: string;
  slot: number; // unique per duel and IP
  pick: Seat;
  winner: string; // comeback ids
  loser: string;
  at: number;
}
/** A live argument. `a` asked for it. */
export interface FightDoc {
  _id: string; // made of the day and both citizens, so two meet at most once a day
  day: string;
  law: string;
  a: string; // uids
  b: string;
  aSide: Side;
  lines: { by: Seat; text: string; at: number }[];
  turn: Seat;
  status: "asked" | "open" | "over";
  last: number; // when somebody last wrote or typed
  touched: number; // when anything changed
  typing?: Partial<Record<Seat, number>>;
  end?: "full" | "silence" | "conceded" | "left" | "declined";
  endedAt?: number;
  judged: number;
  forA: number;
  winner?: Seat;
  wonAt?: number;
  hidden?: boolean;
  deleted?: boolean;
  cleared?: boolean;
}
/** Who won an argument, says one citizen. */
export interface VerdictDoc {
  _id: string; // `${fightId}:${uid}`
  fightId: string;
  uid: string;
  ip: string;
  slot: number; // unique per argument and IP
  pick: Seat;
  at: number;
}
/** One citizen's reaction to a comeback or an argument; a new one replaces it. */
export interface ReactionDoc {
  _id: string; // `${item}:${uid}`
  item: string;
  uid: string;
  emoji: Reaction;
  at: number;
}
/** Two citizens who are never matched again. */
export interface BlockDoc {
  _id: string; // both uids, sorted
  uids: string[];
}
export type ReportKind = "comeback" | "fight" | "today"; // today = the law in force, by day
export interface ReportDoc {
  _id: string; // `${kind}:${item}:${uid}`
  kind: ReportKind;
  item: string;
  uid: string;
  ip: string;
  at: number;
}
/** What a ruler wrote for a day. In force only if they still rule when it starts. */
export interface LawDoc {
  _id: string; // day
  text?: string; // missing on the oldest laws; those are ignored
  defence?: string; // the line rebels have to beat
  by: string;
  uid?: string; // missing on laws from before daily votes; those have reignId
  reignId?: string;
  at?: number;
}
/** Read once, to carry on the ruler from before daily votes. See adopt() in throne.ts. */
export interface OldReignDoc {
  _id: string;
  week: number;
  seq: number;
  rulerUid: string | null;
  rulerName: string;
  startedAt: number;
}
/** Who rules on a day, under which law, and how the day before ended. Written once. */
export interface ThroneDoc {
  _id: string; // day
  rulerUid: string | null;
  rulerName: string;
  since: number; // when their rule began
  partial?: boolean; // they did not have this whole day to write a law
  crowned?: boolean; // put there by an admin during the day
  law: string;
  lawBy: string | null; // null = the palace
  lawUid: string | null;
  defence?: string; // what the ruler says for their law
  flagged?: boolean; // reported by enough people for an admin to look at
  cleared?: boolean; // an admin has looked and it stays
  last?: {
    obey: number;
    rebel: number;
    rulerUid: string | null;
    ruler: string;
    nextUid: string | null;
    next: string;
    funniest?: boolean; // the next ruler wrote the best comeback; missing = drawn at random
    // revolt, asleep: the ruler lost the throne. drawn: it was empty and someone got it.
    // held: the ruler survived a vote. few: only for lack of votes. safe: was not at stake.
    end: "revolt" | "asleep" | "drawn" | "held" | "few" | "safe";
  };
}
export interface StatDoc {
  _id: string; // `${day}:${kind}:${who}`
  day: string;
  kind: "visit" | "vote" | "write" | "argue" | "judge" | "share" | "post"; // post: from the meme days
  who: string;
  at?: number; // the first time that day
  from?: "x" | "other" | "direct"; // visits: where that first one came from
}
export interface RateDoc { _id: string; n: number; until: Date } // MongoDB removes it after that

const collections = (db: Db) => ({
  players: db.collection<PlayerDoc>("g_players"),
  memes: db.collection<MemeDoc>("g_memes"),
  images: db.collection<ImageDoc>("g_images"),
  upvotes: db.collection<{ memeId: string }>("g_votes"),
  comebacks: db.collection<ComebackDoc>("g_comebacks"),
  duels: db.collection<DuelDoc>("g_duels"),
  picks: db.collection<PickDoc>("g_picks"),
  fights: db.collection<FightDoc>("g_fights"),
  verdicts: db.collection<VerdictDoc>("g_verdicts"),
  reactions: db.collection<ReactionDoc>("g_reactions"),
  blocks: db.collection<BlockDoc>("g_blocks"),
  reports: db.collection<ReportDoc>("g_reports"),
  ballots: db.collection<BallotDoc>("g_ballots"),
  laws: db.collection<LawDoc>("g_laws"),
  throne: db.collection<ThroneDoc>("g_throne"),
  oldReigns: db.collection<OldReignDoc>("g_reigns"),
  rate: db.collection<RateDoc>("g_rate"),
  stats: db.collection<StatDoc>("g_stats"),
});

let ready: { db: Db; indexes: Promise<unknown> } | null = null;

export async function gameDb() {
  const { db } = await connectToDatabase();
  const c = collections(db);
  if (ready?.db !== db) {
    const indexes = Promise.all([
      c.ballots.createIndex({ day: 1, ip: 1, slot: 1 }, { unique: true }),
      c.ballots.createIndex({ day: 1, side: 1 }),
      c.players.createIndex({ seen: 1 }),
      // One comeback per law and citizen. The jester has several.
      c.comebacks.createIndex({ day: 1, law: 1, uid: 1 }, { unique: true, partialFilterExpression: { uid: { $type: "string" } } }),
      c.comebacks.createIndex({ day: 1, n: 1, at: -1 }),
      c.comebacks.createIndex({ uid: 1, at: -1 }),
      c.duels.createIndex({ day: 1, judged: -1 }),
      c.picks.createIndex({ duel: 1, ip: 1, slot: 1 }, { unique: true }),
      c.picks.createIndex({ uid: 1, at: -1 }),
      c.picks.createIndex({ at: -1 }),
      c.picks.createIndex({ winner: 1, at: 1 }),
      c.picks.createIndex({ loser: 1, at: 1 }),
      c.fights.createIndex({ day: 1, status: 1 }),
      c.fights.createIndex({ status: 1, last: 1 }),
      c.fights.createIndex({ a: 1, touched: -1 }),
      c.fights.createIndex({ b: 1, touched: -1 }),
      c.verdicts.createIndex({ fightId: 1, ip: 1, slot: 1 }, { unique: true }),
      c.verdicts.createIndex({ uid: 1, at: -1 }),
      c.reactions.createIndex({ item: 1, at: 1 }),
      c.blocks.createIndex({ uids: 1 }),
      c.reports.createIndex({ kind: 1, item: 1, ip: 1 }),
      c.reports.createIndex({ uid: 1, at: -1 }),
      c.rate.createIndex({ until: 1 }, { expireAfterSeconds: 0 }),
      c.stats.createIndex({ day: 1 }),
      c.stats.createIndex({ kind: 1, who: 1, day: 1 }),
    ]);
    ready = { db, indexes };
    indexes.catch(() => (ready = null)); // retry on the next request
  }
  await ready.indexes;
  return c;
}

export const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000;

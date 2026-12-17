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
/** An argument. `a` opened it, and `b` answered from the other side. */
export interface FightDoc {
  _id: string;
  day: string;
  topic: string;
  law: string; // the topic's text
  a: string; // uids
  b?: string;
  aSide: Side;
  lines: { by: Seat; text: string; at: number }[];
  turn: Seat;
  status: "waiting" | "open" | "over";
  last: number; // when the last line was written
  touched: number; // when anything changed
  heldBy?: string; // shown to this citizen, who may answer first
  heldUntil?: number;
  typing?: Partial<Record<Seat, number>>;
  end?: "full" | "silence" | "conceded" | "left";
  endedBy?: Seat; // who conceded or left
  endedAt?: number;
  judged: number;
  forA: number;
  winner?: Seat;
  winnerUid?: string;
  loserUid?: string;
  wonAt?: number;
  hidden?: boolean; // by reports or an admin: shown nowhere, counts for nothing
  deleted?: boolean; // by an admin, for good; the lines are gone
  cleared?: boolean; // restored by an admin: reports no longer hide it
}
/** Who won, says one citizen. */
export interface VerdictDoc {
  _id: string; // `${fightId}:${uid}`
  fightId: string;
  uid: string;
  ip: string;
  slot: number; // unique per argument and IP
  pick: Seat;
  at: number;
}
/** One citizen's reaction to an argument; a new one replaces it. */
export interface ReactionDoc {
  _id: string; // `${fightId}:${uid}`
  fightId: string;
  uid: string;
  emoji: Reaction;
  at: number;
}
/** Two citizens who are never matched again. */
export interface BlockDoc {
  _id: string; // both uids, sorted
  uids: string[];
}
export type ReportKind = "fight" | "today"; // today = the law in force, by day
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
  flagged?: boolean; // reported by enough people for an admin to look at
  cleared?: boolean; // an admin has looked and it stays
  last?: {
    obey: number;
    rebel: number;
    rulerUid: string | null;
    ruler: string;
    nextUid: string | null;
    next: string;
    wins?: number; // arguments the next ruler had won; missing = drawn at random
    // revolt, asleep: the ruler lost the throne. drawn: it was empty and someone got it.
    // held: the ruler survived a vote. few: only for lack of votes. safe: was not at stake.
    end: "revolt" | "asleep" | "drawn" | "held" | "few" | "safe";
  };
}
export interface StatDoc {
  _id: string; // `${day}:${kind}:${who}`
  day: string;
  kind: "visit" | "vote" | "argue" | "judge" | "share" | "post"; // post: from the meme days
  who: string;
}
export interface RateDoc { _id: string; hits: { t: number; n: string }[] }

const collections = (db: Db) => ({
  players: db.collection<PlayerDoc>("g_players"),
  memes: db.collection<MemeDoc>("g_memes"),
  images: db.collection<ImageDoc>("g_images"),
  upvotes: db.collection<{ memeId: string }>("g_votes"),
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
      c.fights.createIndex({ day: 1, status: 1, topic: 1 }),
      c.fights.createIndex({ status: 1, last: 1 }),
      c.fights.createIndex({ a: 1, touched: -1 }),
      c.fights.createIndex({ b: 1, touched: -1 }),
      c.fights.createIndex({ winnerUid: 1 }, { sparse: true }),
      c.verdicts.createIndex({ fightId: 1, ip: 1, slot: 1 }, { unique: true }),
      c.verdicts.createIndex({ uid: 1, at: -1 }),
      c.reactions.createIndex({ fightId: 1, at: 1 }),
      c.blocks.createIndex({ uids: 1 }),
      c.reports.createIndex({ kind: 1, item: 1, ip: 1 }),
      c.reports.createIndex({ uid: 1, at: -1 }),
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

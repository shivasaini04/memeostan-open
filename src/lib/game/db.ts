// The g_ collections and the indexes that keep concurrent requests honest.

import type { Binary, Db } from "mongodb";
import { connectToDatabase } from "../mongodb";
import type { Side } from "./types";

export interface PlayerDoc {
  _id: string; // the cookie uid; never sent to other players
  name: string;
  createdAt: number;
}
export interface MemeDoc {
  _id: string;
  uid: string;
  author: string;
  caption: string;
  captionKey: string;
  week: number;
  createdAt: number;
  upvotes: number;
  // The author's side. Stored under old names so earlier memes need no migration:
  // COMPLIED = obey, GUILTY = rebel.
  verdict: "COMPLIED" | "GUILTY";
  law: string;
  hasImage: boolean;
  official?: boolean; // starter meme from a character
}
export interface ImageDoc { _id: string; data: Binary; type: string }
export interface UpvoteDoc { memeId: string; uid: string; ip: string; createdAt: number }
/** One vote on a day's law. */
export interface BallotDoc {
  _id: string; // `${day}:${uid}`: one per player per day
  day: string;
  uid: string;
  ip: string;
  slot: number; // unique per day and IP, which caps the votes from one network
  side: Side;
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
  last?: {
    obey: number;
    rebel: number;
    rulerUid: string | null;
    ruler: string;
    nextUid: string | null;
    next: string;
    // revolt, asleep: the ruler lost the throne. drawn: it was empty and someone got it.
    // held: the ruler survived a vote. few: only for lack of votes. safe: was not at stake.
    end: "revolt" | "asleep" | "drawn" | "held" | "few" | "safe";
  };
}
export interface StatDoc {
  _id: string; // `${day}:${kind}:${who}`
  day: string;
  kind: "visit" | "vote" | "post" | "share";
  who: string;
}
export interface RateDoc { _id: string; hits: { t: number; n: string }[] }

const collections = (db: Db) => ({
  players: db.collection<PlayerDoc>("g_players"),
  memes: db.collection<MemeDoc>("g_memes"),
  images: db.collection<ImageDoc>("g_images"),
  upvotes: db.collection<UpvoteDoc>("g_votes"),
  ballots: db.collection<BallotDoc>("g_ballots"),
  laws: db.collection<LawDoc>("g_laws"),
  throne: db.collection<ThroneDoc>("g_throne"),
  oldReigns: db.collection<OldReignDoc>("g_reigns"),
  rate: db.collection<RateDoc>("g_rate"),
  daily: db.collection<{ _id: string }>("g_daily"), // days whose official memes are settled
  stats: db.collection<StatDoc>("g_stats"),
});

let ready: { db: Db; indexes: Promise<unknown> } | null = null;

export async function gameDb() {
  const { db } = await connectToDatabase();
  const c = collections(db);
  if (ready?.db !== db) {
    const indexes = Promise.all([
      c.memes.createIndex({ week: 1, captionKey: 1 }, { unique: true }),
      c.memes.createIndex({ createdAt: -1 }),
      c.upvotes.createIndex({ memeId: 1, uid: 1 }, { unique: true }),
      c.upvotes.createIndex({ memeId: 1, ip: 1 }, { unique: true }),
      c.ballots.createIndex({ day: 1, ip: 1, slot: 1 }, { unique: true }),
      c.ballots.createIndex({ day: 1, side: 1 }),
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

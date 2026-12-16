// The g_ collections and the indexes that keep concurrent requests honest.

import type { Binary, Db } from "mongodb";
import { connectToDatabase } from "../mongodb";
import type { Reign } from "./types";

export interface PlayerDoc {
  _id: string; // the cookie uid; never sent to other players
  name: string;
  createdAt: number;
  streak?: number;
  lastPostDay?: string;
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
  crownVotes: number; // upvotes cast within the meme's own week
  // The side picked. Stored under the old names so earlier memes need no migration:
  // COMPLIED = loyal, GUILTY = rebel.
  verdict: "COMPLIED" | "GUILTY";
  law: string;
  reignId: string | null; // reign it was posted under
  hasImage: boolean;
  official?: boolean; // starter meme: no crown votes, no reign
  // Its author's first meme of a reign is worth a point. Memes from before that rule
  // lack this, so bringing the rule in could not move the bar by itself.
  point?: boolean;
}
export interface ImageDoc { _id: string; data: Binary; type: string }
export interface VoteDoc { memeId: string; uid: string; ip: string; createdAt: number }
export interface LawDoc {
  _id: string; // day
  text?: string; // missing on laws from before decrees; those are ignored
  by: string;
  reignId: string;
  at?: number; // when it was decreed
}
/** A week's thrones in order. rulerUid null records that nobody won. */
export interface ReignDoc {
  _id: string; // `${week}:${seq}`
  week: number;
  seq: number;
  rulerUid: string | null;
  rulerName: string;
  startedAt: number;
  endsAt: number;
  flagMemeId: string | null;
  via: Reign["via"];
}
export interface StatDoc {
  _id: string; // `${day}:${kind}:${who}`
  day: string;
  kind: "visit" | "post" | "share";
  who: string;
}
export interface RateDoc { _id: string; hits: { t: number; n: string }[] }

const collections = (db: Db) => ({
  players: db.collection<PlayerDoc>("g_players"),
  memes: db.collection<MemeDoc>("g_memes"),
  images: db.collection<ImageDoc>("g_images"),
  votes: db.collection<VoteDoc>("g_votes"),
  laws: db.collection<LawDoc>("g_laws"),
  reigns: db.collection<ReignDoc>("g_reigns"),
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
      c.memes.createIndex({ uid: 1, createdAt: -1 }),
      c.memes.createIndex({ week: 1, crownVotes: -1, createdAt: 1 }),
      c.memes.createIndex({ reignId: 1, verdict: 1, upvotes: -1, createdAt: 1 }),
      c.votes.createIndex({ memeId: 1, uid: 1 }, { unique: true }),
      c.votes.createIndex({ memeId: 1, ip: 1 }, { unique: true }),
      c.stats.createIndex({ day: 1 }),
      c.stats.createIndex({ kind: 1, who: 1, day: 1 }),
      c.reigns.createIndex({ week: 1, seq: -1 }, { unique: true }),
    ]);
    ready = { db, indexes };
    indexes.catch(() => (ready = null)); // retry on the next request
  }
  await ready.indexes;
  return c;
}

export const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000;

// Limits. `ip` is always the hashed address of a network.

import { randomInt } from "node:crypto";
import type { Collection, Filter, OptionalUnlessRequiredId } from "mongodb";
import { gameDb, isDuplicate } from "./db";
import { GameError } from "./errors";
import { now } from "./time";

// A college or a town on mobile data shares one address, so this is generous.
export const PER_NETWORK = 200;

/**
 * Stores one vote or judgment: once per citizen (its _id) and at most 200 per network
 * for the same question (`scope`). Each takes a free numbered slot of its network, at random, and
 * the unique index on scope + ip + slot keeps that true when many arrive at once.
 */
export async function cast<T extends { _id: string; ip: string; slot: number }>(
  collection: Collection<T>,
  scope: Filter<T>,
  doc: Omit<T, "slot">,
  already: string,
): Promise<void> {
  for (;;) {
    const mine = await collection.find({ ...scope, ip: doc.ip } as Filter<T>, { projection: { _id: 0, slot: 1 } }).toArray();
    const taken = new Set(mine.map((x) => x.slot));
    const free = Array.from({ length: PER_NETWORK }, (_, i) => i).filter((i) => !taken.has(i));
    if (!free.length) break;
    try {
      await collection.insertOne({ ...doc, slot: free[randomInt(free.length)] } as unknown as OptionalUnlessRequiredId<T>);
      return;
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      if ("_id" in ((err as { keyPattern?: object }).keyPattern ?? {})) throw new GameError(409, already);
      // Somebody else took that place in the meantime: there is one free place less, so this ends.
    }
  }
  if (await collection.findOne({ _id: doc._id } as Filter<T>)) throw new GameError(409, already);
  throw new GameError(429, "So many people on your network took part that it is full for today. On mobile data or another Wi-Fi it works.");
}

const WINDOW_MS = 10 * 60 * 1000;

/** Allows `max` actions per 10 minutes for this key, counted atomically. */
export async function limit(key: string, max: number): Promise<void> {
  const { rate } = await gameDb();
  const window = Math.floor(now() / WINDOW_MS);
  const _id = `${key}@${window}`;
  const count = () =>
    rate.findOneAndUpdate({ _id }, { $inc: { n: 1 }, $setOnInsert: { until: new Date((window + 2) * WINDOW_MS) } }, { upsert: true, returnDocument: "after" });
  const doc = await count().catch((err) => {
    if (isDuplicate(err)) return count(); // two first ones at once
    throw err;
  });
  if (doc!.n > max) throw new GameError(429, "Slow down, citizen. Try again in a few minutes.");
}

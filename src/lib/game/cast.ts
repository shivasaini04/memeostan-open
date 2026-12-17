// Limits. `ip` is always the hashed address of a network.

import { randomBytes } from "node:crypto";
import type { Collection, Filter, OptionalUnlessRequiredId } from "mongodb";
import { gameDb, isDuplicate } from "./db";
import { GameError } from "./errors";
import { now } from "./time";

// Whole towns can share one mobile address, so this is generous.
const PER_NETWORK = 30;

/**
 * Stores one vote or judgment: once per citizen (its _id) and at most 30 per network
 * for the same question (`scope`). Each takes a free numbered slot of its network, and
 * the unique index on scope + ip + slot keeps that true when many arrive at once.
 */
export async function cast<T extends { _id: string; ip: string; slot: number }>(
  collection: Collection<T>,
  scope: Filter<T>,
  doc: Omit<T, "slot">,
  already: string,
): Promise<void> {
  let slot = await collection.countDocuments({ ...scope, ip: doc.ip } as Filter<T>);
  for (; slot < PER_NETWORK; slot++) {
    try {
      await collection.insertOne({ ...doc, slot } as unknown as OptionalUnlessRequiredId<T>);
      return;
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      if ("_id" in ((err as { keyPattern?: object }).keyPattern ?? {})) throw new GameError(409, already);
    }
  }
  if (await collection.findOne({ _id: doc._id } as Filter<T>)) throw new GameError(409, already);
  throw new GameError(429, `${PER_NETWORK} people on this network already did. Try another one.`);
}

const WINDOW_MS = 10 * 60 * 1000;

/** Allows `max` actions per 10 minutes for this key, counted atomically. */
export async function limit(key: string, max: number): Promise<void> {
  const { rate } = await gameDb();
  const t = now();
  const n = randomBytes(8).toString("hex");
  const doc = await rate.findOneAndUpdate(
    { _id: key },
    [
      { $set: { hits: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this.t", t - WINDOW_MS] } } } } },
      { $set: { hits: { $cond: [{ $lt: [{ $size: "$hits" }, max] }, { $concatArrays: ["$hits", [{ t, n }]] }, "$hits"] } } },
    ],
    { upsert: true, returnDocument: "after" },
  );
  if (!doc!.hits.some((h) => h.n === n)) throw new GameError(429, "Slow down, citizen. Try again in a few minutes.");
}

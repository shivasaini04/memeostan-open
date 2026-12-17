// Citizens: a name and a face for every cookie, and nothing about the real person.

import { randomInt } from "node:crypto";
import { limit } from "./cast";
import { gameDb, type PlayerDoc } from "./db";
import { GameError } from "./errors";
import { FACES, faceOf } from "./faces";
import { DAY_MS, dayOf, now, startOf } from "./time";
import type { CitizenRecord } from "./types";

const ADJECTIVES = ["Soggy", "Sneaky", "Royal", "Feral", "Sleepy", "Crispy", "Dramatic", "Suspicious", "Wobbly", "Mighty", "Spicy", "Confused", "Forbidden", "Turbo", "Humble", "Grumpy"];
const NOUNS = ["Samosa", "Pigeon", "Goose", "Potato", "Mango", "Capybara", "Pickle", "Noodle", "Walrus", "Paratha", "Goblin", "Cactus", "Biscuit", "Buffalo", "Raccoon", "Turnip"];

const randomName = () =>
  `${ADJECTIVES[randomInt(ADJECTIVES.length)]} ${NOUNS[randomInt(NOUNS.length)]} ${randomInt(10, 100)}`;

/** The citizen behind a cookie, named and stored on their first action. */
export async function ensurePlayer(uid: string): Promise<PlayerDoc> {
  const { players } = await gameDb();
  const player = await players.findOneAndUpdate(
    { _id: uid },
    { $setOnInsert: { name: randomName(), createdAt: now() } },
    { upsert: true, returnDocument: "after" },
  );
  return player!;
}

/** Current names and faces, so a change shows everywhere at once. */
export async function people(uids: (string | null | undefined)[]): Promise<(uid: string, stored?: string) => { name: string; face: string; seen: number }> {
  const { players } = await gameDb();
  const docs = await players.find({ _id: { $in: [...new Set(uids)].filter((u) => typeof u === "string") } }).toArray();
  const known = new Map(docs.map((p) => [p._id, p]));
  return (uid, stored = "A citizen") => ({ name: known.get(uid)?.name ?? stored, face: faceOf(uid, known.get(uid)?.face), seen: known.get(uid)?.seen ?? 0 });
}

/** Their screen is on. Stored at most every few seconds. */
export async function here(uid: string): Promise<void> {
  const { players } = await gameDb();
  await players.updateOne({ _id: uid, $or: [{ seen: { $exists: false } }, { seen: { $lt: now() - 3000 } }] }, { $set: { seen: now() } });
}

export async function changeMe(uid: string, ip: string, change: { face?: unknown; newName?: unknown }): Promise<void> {
  const { players } = await gameDb();
  const { face } = change;
  if (face !== undefined && !(typeof face === "string" && FACES.includes(face))) throw new GameError(400, "No such face.");
  if (face === undefined && change.newName !== true) throw new GameError(400, "Nothing to change.");
  await limit(`me:${ip}`, 60);
  await ensurePlayer(uid);
  await players.updateOne({ _id: uid }, { $set: typeof face === "string" ? { face } : { name: randomName() } });
}

export async function recordOf(uid: string | null): Promise<CitizenRecord> {
  const { players, fights, throne } = await gameDb();
  const player = uid ? await players.findOne({ _id: uid }) : null;
  if (!uid || !player) return { days: 0, wins: 0, reigns: 0 };
  const [wins, reigns] = await Promise.all([
    fights.countDocuments({ winnerUid: uid, hidden: { $ne: true } }),
    throne.distinct("since", { rulerUid: uid }),
  ]);
  return {
    days: (startOf(dayOf(now())) - startOf(dayOf(player.createdAt))) / DAY_MS + 1,
    wins,
    reigns: reigns.length,
  };
}

// Citizens: a name and a face for every cookie, and nothing about the real person.

import { randomInt } from "node:crypto";
import { limit } from "./cast";
import { gameDb, type PlayerDoc } from "./db";
import { GameError } from "./errors";
import { FACES, faceOf } from "./faces";
import { forget } from "./shared";
import { DAY_MS, dayOf, now, startOf } from "./time";
import type { CitizenRecord } from "./types";

const ADJECTIVES = ["Soggy", "Sneaky", "Royal", "Feral", "Sleepy", "Crispy", "Dramatic", "Suspicious", "Wobbly", "Mighty", "Spicy", "Confused", "Forbidden", "Turbo", "Humble", "Grumpy"];
const NOUNS = ["Samosa", "Pigeon", "Goose", "Potato", "Mango", "Capybara", "Pickle", "Noodle", "Walrus", "Paratha", "Goblin", "Cactus", "Biscuit", "Buffalo", "Raccoon", "Turnip"];

const randomName = () =>
  `${ADJECTIVES[randomInt(ADJECTIVES.length)]} ${NOUNS[randomInt(NOUNS.length)]} ${randomInt(10, 100)}`;

/** The citizen behind a cookie, named and stored on their first action. */
export async function ensurePlayer(uid: string): Promise<PlayerDoc> {
  const { players } = await gameDb();
  const known = await players.findOne({ _id: uid });
  if (known) return known;
  const player = await players.findOneAndUpdate(
    { _id: uid },
    { $setOnInsert: { name: randomName(), face: await newFace(), createdAt: now() } },
    { upsert: true, returnDocument: "after" },
  );
  return player!;
}

/** A face that the ruler and the latest writers do not have: those are the first a newcomer meets. */
async function newFace(): Promise<string> {
  const { throne, comebacks } = await gameDb();
  const [d, latest] = await Promise.all([
    throne.findOne({}, { sort: { _id: -1 } }),
    comebacks.find({ uid: { $type: "string" } }).sort({ at: -1 }).limit(8).toArray(),
  ]);
  const uids = [d?.rulerUid, d?.lawUid, ...latest.map((c) => c.uid)].filter((u) => typeof u === "string");
  const who = await people(uids);
  const taken = new Set(uids.map((u) => who(u).face));
  const free = FACES.filter((f) => !taken.has(f));
  return free[randomInt(free.length)];
}

/** Current names and faces, so a change shows everywhere at once. */
export async function people(uids: (string | null | undefined)[]): Promise<(uid: string, stored?: string) => { name: string; face: string }> {
  const { players } = await gameDb();
  const ids = [...new Set(uids)].filter((u) => typeof u === "string");
  const docs = ids.length ? await players.find({ _id: { $in: ids } }).toArray() : [];
  const known = new Map(docs.map((p) => [p._id, p]));
  return (uid, stored = "A citizen") => ({ name: known.get(uid)?.name ?? stored, face: faceOf(uid, known.get(uid)?.face) });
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
  await limit(`me:${ip}`, 500);
  await ensurePlayer(uid);
  await players.updateOne({ _id: uid }, { $set: typeof face === "string" ? { face } : { name: randomName() } });
}

/** Admin: whoever has this name gets another one. */
export async function rename(name: unknown): Promise<number> {
  const { players, throne } = await gameDb();
  if (typeof name !== "string") throw new GameError(400, "Which name?");
  const found = await players.find({ name }).toArray();
  if (!found.length) throw new GameError(404, "Nobody has that name.");
  for (const { _id } of found) {
    const fresh = randomName();
    await players.updateOne({ _id }, { $set: { name: fresh } });
    // Days already settled keep the name in their own words.
    await Promise.all([
      throne.updateMany({ rulerUid: _id }, { $set: { rulerName: fresh } }),
      throne.updateMany({ lawUid: _id }, { $set: { lawBy: fresh } }),
      throne.updateMany({ "last.nextUid": _id }, { $set: { "last.next": fresh } }),
      throne.updateMany({ "last.rulerUid": _id }, { $set: { "last.ruler": fresh } }),
    ]);
  }
  forget();
  return found.length;
}

export async function recordOf(uid: string | null): Promise<CitizenRecord> {
  const { players, comebacks, throne } = await gameDb();
  const player = uid ? await players.findOne({ _id: uid }) : null;
  if (!uid || !player) return { days: 0, wins: 0, reigns: 0 };
  const [wins, reigns] = await Promise.all([
    comebacks
      .aggregate<{ wins: number }>([{ $match: { uid, hidden: { $ne: true } } }, { $group: { _id: null, wins: { $sum: { $add: ["$won", "$jesterWon"] } } } }])
      .toArray(),
    throne.distinct("since", { rulerUid: uid }),
  ]);
  return {
    days: (startOf(dayOf(now())) - startOf(dayOf(player.createdAt))) / DAY_MS + 1,
    wins: wins[0]?.wins ?? 0,
    reigns: reigns.length,
  };
}

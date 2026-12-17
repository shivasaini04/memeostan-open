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
export async function people(uids: (string | null)[]): Promise<(uid: string, stored?: string) => { name: string; face: string }> {
  const { players } = await gameDb();
  const docs = await players.find({ _id: { $in: [...new Set(uids)].filter((u) => u !== null) } }).toArray();
  const known = new Map(docs.map((p) => [p._id, p]));
  return (uid, stored = "A citizen") => ({ name: known.get(uid)?.name ?? stored, face: faceOf(uid, known.get(uid)?.face) });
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
  const { players, rivals, laws, throne } = await gameDb();
  const player = uid ? await players.findOne({ _id: uid }) : null;
  if (!uid || !player) return { days: 0, laws: 0, reigns: 0 };
  const [asRival, asRuler, reigns] = await Promise.all([
    rivals.countDocuments({ uid }),
    laws.countDocuments({ uid }),
    throne.distinct("since", { rulerUid: uid }),
  ]);
  return {
    days: (startOf(dayOf(now())) - startOf(dayOf(player.createdAt))) / DAY_MS + 1,
    laws: asRival + asRuler,
    reigns: reigns.length,
  };
}

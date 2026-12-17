import { randomInt } from "node:crypto";
import { gameDb, type PlayerDoc } from "./db";
import { now } from "./time";

const ADJECTIVES = ["Soggy", "Sneaky", "Royal", "Feral", "Sleepy", "Crispy", "Dramatic", "Suspicious", "Wobbly", "Mighty", "Spicy", "Confused", "Forbidden", "Turbo", "Humble", "Grumpy"];
const NOUNS = ["Samosa", "Pigeon", "Goose", "Potato", "Mango", "Capybara", "Pickle", "Noodle", "Walrus", "Paratha", "Goblin", "Cactus", "Biscuit", "Buffalo", "Raccoon", "Turnip"];

/** The player behind a cookie, named and stored on their first write. */
export async function ensurePlayer(uid: string): Promise<PlayerDoc> {
  const { players } = await gameDb();
  const name = `${ADJECTIVES[randomInt(ADJECTIVES.length)]} ${NOUNS[randomInt(NOUNS.length)]} ${randomInt(10, 100)}`;
  const player = await players.findOneAndUpdate(
    { _id: uid },
    { $setOnInsert: { name, createdAt: now() } },
    { upsert: true, returnDocument: "after" },
  );
  return player!;
}

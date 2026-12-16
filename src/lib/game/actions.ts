// Writes. `ip` is already hashed; `uid` comes from the cookie.

import { randomBytes, randomInt } from "node:crypto";
import { Binary } from "mongodb";
import { gameDb, isDuplicate, type PlayerDoc } from "./db";
import { GameError } from "./errors";
import { parseDecree } from "./laws";
import { record } from "./stats";
import { currentReign, found } from "./reign";
import { getMeme, getState } from "./store";
import { captionKey, cleanCaption, isBlank } from "./text";
import { DAY_MS, dayOf, now, weekStart } from "./time";
import { hasSlur, isAbusive } from "./words";

export const MAX_IMAGE_BYTES = 300 * 1024;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

const ADJECTIVES = ["Soggy", "Sneaky", "Royal", "Feral", "Sleepy", "Crispy", "Dramatic", "Suspicious", "Wobbly", "Mighty", "Spicy", "Confused", "Forbidden", "Turbo", "Humble", "Grumpy"];
const NOUNS = ["Samosa", "Pigeon", "Goose", "Potato", "Mango", "Capybara", "Pickle", "Noodle", "Walrus", "Paratha", "Goblin", "Cactus", "Biscuit", "Buffalo", "Raccoon", "Turnip"];

async function ensurePlayer(uid: string): Promise<PlayerDoc> {
  const { players } = await gameDb();
  const name = `${ADJECTIVES[randomInt(ADJECTIVES.length)]} ${NOUNS[randomInt(NOUNS.length)]} ${randomInt(10, 100)}`;
  const player = await players.findOneAndUpdate(
    { _id: uid },
    { $setOnInsert: { name, createdAt: now() } },
    { upsert: true, returnDocument: "after" },
  );
  return player!;
}

function imageType(data: Buffer): string | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "image/png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Takes one of the IP's post slots atomically; returns a function that gives it back. */
async function takeSlot(ip: string): Promise<() => Promise<unknown>> {
  const { rate } = await gameDb();
  const t = now();
  const n = randomBytes(8).toString("hex");
  const doc = await rate.findOneAndUpdate(
    { _id: ip },
    [
      { $set: { hits: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this.t", t - RATE_WINDOW_MS] } } } } },
      { $set: { hits: { $cond: [{ $lt: [{ $size: "$hits" }, RATE_LIMIT] }, { $concatArrays: ["$hits", [{ t, n }]] }, "$hits"] } } },
    ],
    { upsert: true, returnDocument: "after" },
  );
  if (!doc!.hits.some((h) => h.n === n)) throw new GameError(429, "Slow down, citizen. Try again in a few minutes.");
  return () => rate.updateOne({ _id: ip }, { $pull: { hits: { n } } });
}

type PostInput = { caption: unknown; side: unknown; image?: Buffer | null };

function checkPost(input: PostInput) {
  const caption = typeof input.caption === "string" ? cleanCaption(input.caption) : "";
  if (isBlank(caption)) throw new GameError(400, "Write a caption.");
  if ([...caption].length > 200) throw new GameError(400, "Captions are 200 characters at most.");
  if (hasSlur(caption)) throw new GameError(400, "No slurs in Memeostan.");
  if (input.side !== "loyal" && input.side !== "rebel") throw new GameError(400, "Pick a side: obey or rebel.");
  const verdict = input.side === "rebel" ? ("GUILTY" as const) : ("COMPLIED" as const); // see MemeDoc
  const image = input.image ?? null;
  if (image && image.length > MAX_IMAGE_BYTES) throw new GameError(413, "That picture is too big (300KB max).");
  const type = image ? imageType(image) : null;
  if (image && !type) throw new GameError(400, "Pictures must be JPEG, PNG or WebP.");
  return { caption, verdict, image, type };
}

/** Stores a checked post under today's decree. */
async function publish(
  { caption, verdict, image, type }: ReturnType<typeof checkPost>,
  by: { uid: string; author: string; official?: boolean },
): Promise<string> {
  const db = await gameDb();
  const id = randomBytes(12).toString("hex");
  const { law, reign, now: t } = await getState(null);
  try {
    // The image goes first so a meme is never visible without its picture.
    if (image) await db.images.insertOne({ _id: id, data: new Binary(image), type: type! });
    await db.memes.insertOne({
      _id: id,
      ...by,
      caption,
      captionKey: captionKey(caption),
      week: weekStart(t),
      createdAt: t,
      upvotes: 0,
      crownVotes: 0,
      verdict,
      law: law.text,
      // Official memes belong to no reign, so they never feed a revolution.
      reignId: by.official ? null : (reign?.id ?? null),
      hasImage: !!image,
      point: !by.official,
    });
  } catch (err) {
    await db.images.deleteOne({ _id: id });
    if (isDuplicate(err)) throw new GameError(409, "Someone already posted that caption this week.");
    throw err;
  }
  return id;
}

export async function createPost(uid: string, ip: string, input: PostInput) {
  const post = checkPost(input);
  const refund = await takeSlot(ip);
  const player = await ensurePlayer(uid);
  let id: string;
  try {
    id = await publish(post, { uid, author: player.name });
  } catch (err) {
    await refund();
    throw err;
  }

  const db = await gameDb();
  const t = now();
  const today = dayOf(t);
  await db.players.updateOne({ _id: uid }, [
    {
      $set: {
        streak: {
          $switch: {
            branches: [
              { case: { $eq: ["$lastPostDay", today] }, then: "$streak" },
              { case: { $eq: ["$lastPostDay", dayOf(t - DAY_MS)] }, then: { $add: ["$streak", 1] } },
            ],
            default: 1,
          },
        },
        lastPostDay: today,
      },
    },
  ]);
  await record("post", uid);
  const moved = await scored(id, t);
  const state = await getState(uid);
  return { state, moved, meme: state.memes.find((m) => m.id === id) ?? (await getMeme(id, uid))! };
}

/** Did this meme itself move the bar: its author's first this reign (today, if no ruler). */
async function scored(id: string, t: number): Promise<boolean> {
  const db = await gameDb();
  const meme = (await db.memes.findOne({ _id: id }))!;
  const scope = meme.reignId ? { reignId: meme.reignId } : { createdAt: { $gte: Date.parse(dayOf(t)) } };
  const first = await db.memes.findOne({ uid: meme.uid, ...scope }, { sort: { createdAt: 1, _id: 1 } });
  const reign = meme.reignId ? await db.reigns.findOne({ _id: meme.reignId }) : null;
  return first?._id === id && reign?.rulerUid !== meme.uid;
}

/** A starter meme under a character name. No cookie can ever hold this uid. */
export async function seed(name: unknown, input: PostInput) {
  const author = typeof name === "string" ? cleanCaption(name) : "";
  if (isBlank(author) || [...author].length > 40 || hasSlur(author)) throw new GameError(400, "Give the character a name.");
  const post = checkPost({ ...input, side: input.side ?? "loyal" });
  const id = await publish(post, { uid: "official", author, official: true });
  return { meme: (await getMeme(id))! };
}

export async function upvote(uid: string, ip: string, memeId: unknown) {
  const db = await gameDb();
  await currentReign(); // settle last week's election before any new vote lands
  const meme =
    typeof memeId === "string" && /^[a-f0-9]{24}$/.test(memeId) ? await db.memes.findOne({ _id: memeId }) : null;
  if (!meme) throw new GameError(404, "No such meme.");
  if (meme.uid === uid) throw new GameError(403, "You cannot upvote your own meme.");
  const t = now();
  try {
    await db.votes.insertOne({ memeId: meme._id, uid, ip, createdAt: t });
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "Already upvoted from this browser or network.");
    throw err;
  }
  await ensurePlayer(uid);
  await db.memes.updateOne(
    { _id: meme._id },
    { $inc: { upvotes: 1, crownVotes: !meme.official && weekStart(t) === meme.week ? 1 : 0 } },
  );
  return { state: await getState(uid) };
}

export async function decree(uid: string, input: unknown) {
  const db = await gameDb();
  const { reign } = await currentReign();
  if (reign?.rulerUid !== uid) throw new GameError(403, "Only the ruler can decree.");
  const text = parseDecree(input);
  if (!text) throw new GameError(400, "A decree is one line of 3 to 120 characters.");
  if (isAbusive(text)) throw new GameError(400, "Even a dictator cannot decree those words.");
  try {
    // Once per reign: a new ruler may replace an overthrown ruler's decree.
    await db.laws.replaceOne(
      { _id: dayOf(now() + DAY_MS), $or: [{ reignId: { $ne: reign._id } }, { text: { $exists: false } }] },
      { text, by: reign.rulerName, reignId: reign._id, at: now() },
      { upsert: true },
    );
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "Tomorrow's decree is already made.");
    throw err;
  }
  return { state: await getState(uid) };
}

export async function recordShare(ip: string, memeId: unknown) {
  const meme = typeof memeId === "string" ? await getMeme(memeId) : null;
  if (!meme) throw new GameError(404, "No such meme.");
  if (!meme.official) await record("share", `${ip}:${meme.id}`);
  return { ok: true };
}

export async function crown(uid: string) {
  const player = await ensurePlayer(uid);
  await found(uid, player.name);
  return { state: await getState(uid) };
}

export async function deleteMeme(uid: string | null, memeId: unknown) {
  const db = await gameDb();
  if (typeof memeId !== "string" || !/^[a-f0-9]{24}$/.test(memeId)) throw new GameError(404, "No such meme.");
  const { deletedCount } = await db.memes.deleteOne({ _id: memeId });
  await Promise.all([
    db.images.deleteOne({ _id: memeId }),
    db.votes.deleteMany({ memeId }),
    db.reigns.updateMany({ flagMemeId: memeId }, { $set: { flagMemeId: null } }),
  ]);
  if (!deletedCount) throw new GameError(404, "No such meme.");
  return { state: await getState(uid) };
}

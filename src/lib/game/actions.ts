// Writes. `ip` is already hashed; `uid` comes from the cookie.

import { randomBytes } from "node:crypto";
import { Binary } from "mongodb";
import { gameDb, isDuplicate } from "./db";
import { GameError } from "./errors";
import { parseLaw } from "./laws";
import { ensurePlayer } from "./players";
import { record } from "./stats";
import { getMeme, getState } from "./store";
import { captionKey, cleanCaption, isBlank } from "./text";
import { enthrone, today } from "./throne";
import { dayAfter, now, weekStart } from "./time";
import type { Side } from "./types";
import { hasSlur, isAbusive } from "./words";

export const MAX_IMAGE_BYTES = 300 * 1024;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const VOTES_PER_IP = 5;

/** One tap on today's law: once per player, final. */
export async function vote(uid: string, ip: string, side: unknown) {
  if (side !== "obey" && side !== "rebel") throw new GameError(400, "Obey or rebel?");
  const { ballots } = await gameDb();
  const { _id: day, lawUid } = await today();
  if (lawUid === uid) throw new GameError(403, "You cannot vote on your own law.");
  // Each vote takes a free slot of its network; the unique index keeps that fair
  // when friends on one Wi-Fi vote at the same moment.
  for (let slot = 0; ; slot++) {
    if (slot === VOTES_PER_IP) throw new GameError(429, `${VOTES_PER_IP} votes already came from this network today.`);
    try {
      await ballots.insertOne({ _id: `${day}:${uid}`, day, uid, ip, slot, side, at: now() });
      break;
    } catch (err) {
      if (!isDuplicate(err)) throw err;
      if ("_id" in ((err as { keyPattern?: object }).keyPattern ?? {})) {
        throw new GameError(409, "You already voted today. Votes are final.");
      }
    }
  }
  await ensurePlayer(uid);
  await record("vote", uid);
  return { state: await getState(uid) };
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

type PostInput = { caption: unknown; image?: Buffer | null };

function checkPost(input: PostInput) {
  const caption = typeof input.caption === "string" ? cleanCaption(input.caption) : "";
  if (isBlank(caption)) throw new GameError(400, "Write a caption.");
  if ([...caption].length > 200) throw new GameError(400, "Captions are 200 characters at most.");
  if (hasSlur(caption)) throw new GameError(400, "No slurs in Memeostan.");
  const image = input.image ?? null;
  if (image && image.length > MAX_IMAGE_BYTES) throw new GameError(413, "That picture is too big (300KB max).");
  const type = image ? imageType(image) : null;
  if (image && !type) throw new GameError(400, "Pictures must be JPEG, PNG or WebP.");
  return { caption, image, type };
}

/** Stores a checked post under today's law. */
async function publish(
  { caption, image, type }: ReturnType<typeof checkPost>,
  side: Side,
  by: { uid: string; author: string; official?: boolean },
): Promise<string> {
  const db = await gameDb();
  const id = randomBytes(12).toString("hex");
  const { law } = await today();
  const t = now();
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
      verdict: side === "rebel" ? "GUILTY" : "COMPLIED", // see MemeDoc
      law,
      hasImage: !!image,
    });
  } catch (err) {
    await db.images.deleteOne({ _id: id });
    if (isDuplicate(err)) throw new GameError(409, "Someone already posted that caption this week.");
    throw err;
  }
  return id;
}

/** An optional extra after voting. The side is the player's vote; a ruler defends their own law. */
export async function createPost(uid: string, ip: string, input: PostInput) {
  const post = checkPost(input);
  const { ballots } = await gameDb();
  const { _id: day, lawUid } = await today();
  const side = (await ballots.findOne({ _id: `${day}:${uid}` }))?.side ?? (lawUid === uid ? "obey" : null);
  if (!side) throw new GameError(403, "Vote first, then defend your side.");
  const refund = await takeSlot(ip);
  let id: string;
  try {
    id = await publish(post, side, { uid, author: (await ensurePlayer(uid)).name });
  } catch (err) {
    await refund();
    throw err;
  }
  await record("post", uid);
  return { state: await getState(uid), meme: (await getMeme(id, uid))! };
}

/** A starter meme under a character name. No cookie can ever hold this uid. */
export async function seed(name: unknown, side: unknown, input: PostInput) {
  const author = typeof name === "string" ? cleanCaption(name) : "";
  if (isBlank(author) || [...author].length > 40 || hasSlur(author)) throw new GameError(400, "Give the character a name.");
  const post = checkPost(input);
  const id = await publish(post, side === "rebel" ? "rebel" : "obey", { uid: "official", author, official: true });
  return { meme: (await getMeme(id))! };
}

export async function upvote(uid: string, ip: string, memeId: unknown) {
  const db = await gameDb();
  const meme =
    typeof memeId === "string" && /^[a-f0-9]{24}$/.test(memeId) ? await db.memes.findOne({ _id: memeId }) : null;
  if (!meme) throw new GameError(404, "No such meme.");
  if (meme.uid === uid) throw new GameError(403, "You cannot upvote your own meme.");
  try {
    await db.upvotes.insertOne({ memeId: meme._id, uid, ip, createdAt: now() });
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "Already upvoted from this browser or network.");
    throw err;
  }
  await ensurePlayer(uid);
  await db.memes.updateOne({ _id: meme._id }, { $inc: { upvotes: 1 } });
  return { state: await getState(uid) };
}

/** The ruler's law for tomorrow, once a day. */
export async function writeLaw(uid: string, input: unknown) {
  const db = await gameDb();
  const { _id: day, rulerUid, rulerName } = await today();
  if (rulerUid !== uid) throw new GameError(403, "Only the ruler can make laws.");
  const text = parseLaw(input);
  if (!text) throw new GameError(400, "A law is one line of 3 to 120 characters.");
  if (isAbusive(text)) throw new GameError(400, "Even a ruler cannot use those words.");
  try {
    // May replace what a ruler dethroned earlier today had written.
    await db.laws.replaceOne(
      { _id: dayAfter(day), uid: { $ne: uid } },
      { text, by: rulerName, uid, at: now() },
      { upsert: true },
    );
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "Tomorrow's law is already made.");
    throw err;
  }
  return { state: await getState(uid) };
}

/** A share of a meme, or of today's law when no meme is named. */
export async function recordShare(ip: string, memeId: unknown) {
  if (memeId === undefined) {
    await record("share", `${ip}:law`);
    return { ok: true };
  }
  const meme = typeof memeId === "string" ? await getMeme(memeId) : null;
  if (!meme) throw new GameError(404, "No such meme.");
  if (!meme.official) await record("share", `${ip}:${meme.id}`);
  return { ok: true };
}

export async function crown(uid: string) {
  await enthrone(uid);
  return { state: await getState(uid) };
}

export async function deleteMeme(uid: string | null, memeId: unknown) {
  const db = await gameDb();
  if (typeof memeId !== "string" || !/^[a-f0-9]{24}$/.test(memeId)) throw new GameError(404, "No such meme.");
  const { deletedCount } = await db.memes.deleteOne({ _id: memeId });
  await Promise.all([db.images.deleteOne({ _id: memeId }), db.upvotes.deleteMany({ memeId })]);
  if (!deletedCount) throw new GameError(404, "No such meme.");
  return { state: await getState(uid) };
}

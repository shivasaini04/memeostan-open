// Arguments: two citizens on different sides of one topic, three lines each, in turns.

import { randomBytes } from "node:crypto";
import { limit } from "./cast";
import { gameDb, type FightDoc, type ThroneDoc } from "./db";
import { GameError } from "./errors";
import { ensurePlayer, here } from "./players";
import { forgetRace, persons } from "./standings";
import { record } from "./stats";
import { cleanText, isBlank } from "./text";
import { today } from "./throne";
import { dayOf, now, startOf } from "./time";
import { holdMs, liveMs, silenceMs, TYPING_MS } from "./timing";
import { findTopic, MAIN, topicsFor } from "./topics";
import type { FightView, Seat, Side, TopicView } from "./types";
import { hasContact, hasSlur } from "./words";

export const LINES_EACH = 3;
const MAX_OPEN = 5;

const other = (side: Side): Side => (side === "obey" ? "rebel" : "obey");
const flip = (seat: Seat): Seat => (seat === "a" ? "b" : "a");
export const seatOf = (f: FightDoc, uid: string | null): Seat | null => (!uid ? null : f.a === uid ? "a" : f.b === uid ? "b" : null);
export const isId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
const visible = { hidden: { $ne: true } };

export function checkSide(side: unknown): Side {
  if (side !== "obey" && side !== "rebel") throw new GameError(400, "Obey or rebel?");
  return side;
}

function checkLine(input: unknown): string {
  const text = typeof input === "string" ? cleanText(input) : "";
  if (isBlank(text) || [...text].length > 140) throw new GameError(400, "A line is 1 to 140 characters.");
  if (hasSlur(text)) throw new GameError(400, "No slurs in Memeostan.");
  if (hasContact(text)) throw new GameError(400, "No links, handles or phone numbers. Nobody here knows who you are.");
  return text;
}

/** Ends the arguments that went quiet, or whose day is over. Both have spoken in every open one. */
export async function endSilent(): Promise<void> {
  const { fights } = await gameDb();
  const t = now();
  await fights.updateMany(
    { status: "open", $or: [{ last: { $lt: t - silenceMs() } }, { day: { $lt: dayOf(t) } }] },
    { $set: { status: "over", end: "silence", endedAt: t, touched: t } },
  );
}

/** The viewer's side on a topic, if it is settled: by their vote, or by arguing about it before. */
async function sideOn(uid: string, d: ThroneDoc, topic: string): Promise<Side | null> {
  const { ballots, fights } = await gameDb();
  const ballot = await ballots.findOne({ _id: `${d._id}:${uid}` });
  const wrote = d.lawUid === uid;
  if (!ballot && !wrote) throw new GameError(403, "Vote on today's law first.");
  if (topic === MAIN) return wrote ? "obey" : ballot!.side;
  const before = await fights.findOne({ day: d._id, topic, $or: [{ a: uid }, { b: uid }] });
  return before && (before.a === uid ? before.aSide : other(before.aSide));
}

/** Those the viewer must not meet on this topic: themselves, blocked ones, whoever they reported today, and whoever they met there today. */
async function strangersTo(uid: string, day: string): Promise<(topic: string) => Set<string>> {
  const { blocks, fights, reports } = await gameDb();
  const items = await reports.distinct("item", { uid, kind: "fight", at: { $gte: startOf(day) } });
  const [blocked, reported, met] = await Promise.all([
    blocks.find({ uids: uid }).toArray(),
    fights.find({ _id: { $in: items } }).toArray(),
    fights.find({ day, $or: [{ a: uid }, { b: uid }] }).project<{ topic: string; a: string; b?: string }>({ topic: 1, a: 1, b: 1 }).toArray(),
  ]);
  return (topic) => new Set([uid, ...blocked.flatMap((x) => x.uids), ...reported.flatMap((f) => [f.a, f.b ?? uid]), ...met.filter((f) => f.topic === topic).flatMap((f) => [f.a, f.b ?? uid])]);
}

const free = (uid: string) => ({ $or: [{ heldBy: { $exists: false } }, { heldBy: uid }, { heldUntil: { $lt: now() } }] });

/** Finds a line waiting on the other side and keeps it for this citizen for a while. */
async function claim(uid: string, d: ThroneDoc, topic: string, side: Side): Promise<FightDoc | null> {
  const { fights, players } = await gameDb();
  const not = (await strangersTo(uid, d._id))(topic);
  const waiting = await fights
    .find({ day: d._id, status: "waiting", topic, aSide: other(side), a: { $nin: [...not] }, ...visible, ...free(uid) })
    .sort({ last: 1 })
    .limit(50)
    .toArray();
  const seen = new Set((await players.find({ _id: { $in: waiting.map((f) => f.a) }, seen: { $gt: now() - liveMs() } }).toArray()).map((p) => p._id));
  // Whoever is here to answer back first, then the rest; the ruler ahead of others in each. Then the longest waiting.
  const rank = (f: FightDoc) => (seen.has(f.a) ? 0 : 2) + (f.a === d.rulerUid ? 0 : 1);
  for (const f of waiting.sort((x, y) => rank(x) - rank(y))) {
    const held = await fights.findOneAndUpdate(
      { _id: f._id, status: "waiting", ...visible, ...free(uid) },
      { $set: { heldBy: uid, heldUntil: now() + holdMs() } },
      { returnDocument: "after" },
    );
    if (held) return held;
  }
  return null;
}

async function checkRoom(uid: string, day: string) {
  const { fights } = await gameDb();
  if ((await fights.countDocuments({ day, status: { $ne: "over" }, $or: [{ a: uid }, { b: uid }], ...visible })) >= MAX_OPEN) {
    throw new GameError(409, `You have ${MAX_OPEN} arguments open. Finish one first.`);
  }
}

/** One waiting line from the other side, or null: then the viewer opens. */
export async function match(uid: string, topicId: unknown, side: unknown): Promise<FightView | null> {
  const d = await today();
  const topic = findTopic(d, topicId);
  const mine = (await sideOn(uid, d, topic.id)) ?? checkSide(side);
  await limit(`match:${uid}`, 60);
  await endSilent();
  await checkRoom(uid, d._id);
  const { fights } = await gameDb();
  // Looking at one line frees the last one.
  await fights.updateMany({ heldBy: uid, status: "waiting" }, { $unset: { heldBy: "", heldUntil: "" } });
  const found = await claim(uid, d, topic.id, mine);
  return found && view(found, uid);
}

async function answer(uid: string, f: FightDoc, text: string): Promise<FightDoc | null> {
  const { fights } = await gameDb();
  const t = now();
  return fights.findOneAndUpdate(
    { _id: f._id, status: "waiting", ...visible, ...free(uid) },
    { $set: { b: uid, status: "open", turn: "a", last: t, touched: t }, $push: { lines: { by: "b", text, at: t } }, $unset: { heldBy: "", heldUntil: "" } },
    { returnDocument: "after" },
  );
}

/**
 * Two who open on opposite sides at the same moment do not see each other's line until
 * both are stored. So whoever finds one right after storing their own takes theirs back
 * and answers instead. If both find each other, the one with the lower id lets the other go first.
 */
async function meet(uid: string, d: ThroneDoc, own: FightDoc): Promise<FightDoc> {
  const { fights } = await gameDb();
  const found = await claim(uid, d, own.topic, own.aSide);
  if (!found) return own;
  if (own._id < found._id) await new Promise((done) => setTimeout(done, 250));
  const { deletedCount } = await fights.deleteOne({ _id: own._id, status: "waiting" });
  if (!deletedCount) return (await fights.findOne({ _id: own._id })) ?? own; // they answered it
  const joined = await answer(uid, found, own.lines[0].text);
  if (joined) return joined;
  await fights.insertOne(own);
  return own;
}

/** A line: the next one in an argument, the answer to a waiting one, or a new opening. */
export async function say(uid: string, ip: string, to: { id?: unknown; topic?: unknown; side?: unknown }, input: unknown): Promise<FightView> {
  const text = checkLine(input);
  const d = await today();
  await limit(`say:${uid}`, 40);
  await limit(`says:${ip}`, 300);
  await endSilent();
  const { fights } = await gameDb();
  const t = now();
  let f: FightDoc | null;

  if (to.id !== undefined) {
    f = isId(to.id) ? await fights.findOne({ _id: to.id, day: d._id, ...visible }) : null;
    if (!f) throw new GameError(404, "That argument is gone.");
    const seat = seatOf(f, uid);
    if (f.status === "waiting") {
      if (seat) throw new GameError(409, "Nobody has answered you yet.");
      const side = await sideOn(uid, d, f.topic);
      if (side === f.aSide) throw new GameError(409, "You are on the same side.");
      if ((await strangersTo(uid, d._id))(f.topic).has(f.a)) throw new GameError(409, "You two have met already.");
      await checkRoom(uid, d._id);
      await ensurePlayer(uid);
      f = await answer(uid, f, text);
      if (!f) throw new GameError(409, "Someone else answered first.");
    } else {
      if (!seat) throw new GameError(409, "Someone else answered first.");
      if (f.status === "over") throw new GameError(409, "This argument is over.");
      if (f.turn !== seat) throw new GameError(409, "Wait for their answer.");
      const n = f.lines.length + 1;
      const last = n === 2 * LINES_EACH ? { status: "over" as const, end: "full" as const, endedAt: t } : {};
      f = await fights.findOneAndUpdate(
        { _id: f._id, status: "open", turn: seat, lines: { $size: n - 1 }, ...visible },
        { $push: { lines: { by: seat, text, at: t } }, $set: { turn: flip(seat), last: t, touched: t, ...last } },
        { returnDocument: "after" },
      );
      if (!f) throw new GameError(409, "Wait for their answer.");
    }
  } else {
    const topic = findTopic(d, to.topic);
    const side = (await sideOn(uid, d, topic.id)) ?? checkSide(to.side);
    await checkRoom(uid, d._id);
    await ensurePlayer(uid);
    // Someone may have opened from the other side in the meantime; then the two have met.
    const found = await claim(uid, d, topic.id, side);
    f = found && (await answer(uid, found, text));
    if (!f) {
      f = {
        _id: randomBytes(12).toString("hex"), day: d._id, topic: topic.id, law: topic.law, a: uid, aSide: side,
        lines: [{ by: "a", text, at: t }], turn: "b", status: "waiting", last: t, touched: t, judged: 0, forA: 0,
      };
      await fights.insertOne(f);
      f = await meet(uid, d, f);
    }
  }
  await Promise.all([record("argue", uid), here(uid)]);
  return view(f, uid);
}

/** Asked every moment by whoever has the argument on their screen. */
export async function live(uid: string, id: unknown, typing: boolean): Promise<FightView> {
  const { fights } = await gameDb();
  await Promise.all([endSilent(), here(uid)]);
  const f = isId(id) ? await fights.findOne({ _id: id, ...visible }) : null;
  if (!f) throw new GameError(404, "That argument is gone.");
  const seat = seatOf(f, uid);
  if (typing && seat && f.status === "open") await fights.updateOne({ _id: f._id }, { $set: { [`typing.${seat}`]: now() } });
  if (typing && f.heldBy === uid) await fights.updateOne({ _id: f._id, heldBy: uid, status: "waiting" }, { $set: { heldUntil: now() + holdMs() } });
  if (!seat && f.heldBy !== uid) throw new GameError(403, "Someone else is answering this one.");
  return view(f, uid);
}

/** Ends an argument: "you win this one", or leaving it, with or without never meeting them again. */
export async function end(uid: string, id: unknown, how: unknown): Promise<FightView> {
  if (how !== "concede" && how !== "leave" && how !== "block") throw new GameError(400, "End it how?");
  const { fights, blocks } = await gameDb();
  await today();
  await endSilent();
  const f = isId(id) ? await fights.findOne({ _id: id, ...visible }) : null;
  const seat = f && seatOf(f, uid);
  if (!f || !seat) throw new GameError(404, "That argument is gone.");
  if (how === "block") {
    if (!f.b) throw new GameError(409, "Nobody has answered you yet.");
    const uids = [f.a, f.b].sort();
    await blocks.updateOne({ _id: uids.join(":") }, { $set: { uids } }, { upsert: true });
    if (f.status === "over") return view(f, uid);
  }
  if (how === "concede" && f.status === "waiting") throw new GameError(409, "Nobody has answered you yet.");
  const t = now();
  const winner = flip(seat);
  const won = how === "concede" ? { winner, winnerUid: f[winner]!, loserUid: uid, wonAt: t } : {};
  const ended = await fights.findOneAndUpdate(
    { _id: f._id, status: { $ne: "over" }, ...visible },
    { $set: { status: "over", end: how === "concede" ? "conceded" : "left", endedBy: seat, endedAt: t, touched: t, ...won }, $unset: { heldBy: "", heldUntil: "" } },
    { returnDocument: "after" },
  );
  if (!ended) throw new GameError(409, "This argument is over.");
  forgetRace();
  return view(ended, uid);
}

/** What there is to argue about today, and how many wait for an answer. */
export async function topics(uid: string | null): Promise<TopicView[]> {
  const { fights } = await gameDb();
  const d = await today();
  const all = [{ id: MAIN, law: d.law }, ...topicsFor(d._id)];
  const [waiting, not] = await Promise.all([
    fights.find({ day: d._id, status: "waiting", ...visible, ...free(uid ?? "") }).limit(500).toArray(),
    uid ? strangersTo(uid, d._id) : null,
  ]);
  return Promise.all(
    all.map(async (topic) => {
      const open = waiting.filter((f) => f.topic === topic.id && !not?.(topic.id).has(f.a));
      const rebel = open.filter((f) => f.aSide === "rebel").length;
      return { ...topic, side: uid ? await sideOn(uid, d, topic.id) : null, waiting: { rebel, obey: open.length - rebel } };
    }),
  );
}

/** The viewer's own arguments of the day, latest first. */
export async function ownFights(uid: string, day: string): Promise<FightView[]> {
  const { fights } = await gameDb();
  const docs = await fights.find({ day, $or: [{ a: uid }, { b: uid }], ...visible }).sort({ touched: -1 }).limit(12).toArray();
  return views(docs.filter((f) => f.end !== "left" || f.b), uid);
}

export async function views(docs: FightDoc[], uid: string | null): Promise<FightView[]> {
  const { verdicts, reactions } = await gameDb();
  const ids = uid ? docs.map((f) => `${f._id}:${uid}`) : [];
  const [who, d, judged, reacted] = await Promise.all([
    persons(docs.flatMap((f) => [f.a, f.b])),
    today(),
    ids.length ? verdicts.find({ _id: { $in: ids } }).toArray() : [],
    ids.length ? reactions.find({ _id: { $in: ids } }).toArray() : [],
  ]);
  const t = now();
  return docs.map((f) => {
    const person = (id: string) => {
      const { seen: _, ...shown } = who(id);
      return shown;
    };
    const mine = seatOf(f, uid);
    const pick = judged.find((v) => v.fightId === f._id)?.pick ?? null;
    const them = mine && f[flip(mine)];
    const past = f.day !== d._id;
    const over = past && f.status !== "over";
    return {
      id: f._id,
      v: f.touched,
      topic: f.topic,
      law: f.law,
      a: person(f.a),
      b: f.b ? person(f.b) : null,
      aSide: f.aSide,
      lines: f.lines.map(({ by, text }) => ({ by, text })),
      turn: f.turn,
      status: over ? "over" : f.status,
      end: over ? "day" : (f.end ?? null),
      mine,
      here: !!them && who(them).seen > t - liveMs(),
      typing: !!mine && (f.typing?.[flip(mine)] ?? 0) > t - TYPING_MS && f.turn !== mine,
      score: mine || pick || f.end === "conceded" ? { judged: f.judged, forA: f.forA, winner: f.winner ?? null } : null,
      pick,
      reaction: reacted.find((r) => r.fightId === f._id)?.emoji ?? null,
      past,
    };
  });
}
export const view = async (f: FightDoc, uid: string | null) => (await views([f], uid))[0];

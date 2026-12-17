// Live arguments, a bonus: two citizens on different sides of today's law who are both
// here and both said yes. Three lines each, in turns.

import { limit } from "./cast";
import { gameDb, isDuplicate, type FightDoc, type ThroneDoc } from "./db";
import { GameError } from "./errors";
import { checkLine } from "./laws";
import { idOf, other } from "./lines";
import { here } from "./players";
import { shared } from "./shared";
import { persons } from "./standings";
import { record } from "./stats";
import { today } from "./throne";
import { now } from "./time";
import { askMs, liveMs, PEACE_MS, silenceMs, TYPING_MS } from "./timing";
import type { FightView, Live, Seat, Side } from "./types";

export const LINES_EACH = 3;
const LINE_MAX = 140;

const flip = (seat: Seat): Seat => (seat === "a" ? "b" : "a");
export const seatOf = (f: FightDoc, uid: string | null): Seat | null => (!uid ? null : f.a === uid ? "a" : f.b === uid ? "b" : null);
export const isId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
const visible = { hidden: { $ne: true } };
const gone = () => new GameError(404, "That argument is gone.");

/** Ends the arguments that went quiet, and questions nobody answered. */
export const endSilent = (): Promise<void> => shared("silent", 1000, endQuiet);

async function endQuiet(): Promise<void> {
  const { fights } = await gameDb();
  const t = now();
  await Promise.all([
    fights.updateMany({ status: "open", last: { $lt: t - silenceMs() } }, { $set: { status: "over", end: "silence", endedAt: t, touched: t } }),
    fights.updateMany({ status: "asked", last: { $lt: t - askMs() } }, { $set: { status: "over", end: "declined", endedAt: t, touched: t } }),
  ]);
}

/** Who has the game open now, and which side they took. */
async function online(day: string): Promise<{ uid: string; side: Side | null }[]> {
  const { ballots, players } = await gameDb();
  const uids = (await players.find({ seen: { $gt: now() - liveMs() } }).limit(200).toArray()).map((p) => p._id);
  const votes = uids.length ? await ballots.find({ _id: { $in: uids.map((u) => `${day}:${u}`) } }).toArray() : [];
  const sides = new Map(votes.map((v) => [v.uid, v.side]));
  return uids.map((uid) => ({ uid, side: sides.get(uid) ?? null }));
}

const busy = (uids: string[]) => ({ status: { $in: ["asked" as const, "open" as const] }, $or: [{ a: { $in: uids } }, { b: { $in: uids } }], ...visible });
/** Names a person to the screen without giving their id away. */
const handle = (uid: string, day: string) => idOf(`here:${day}:${uid}`);

/** Who is here now, on the other side, and free to argue with this citizen. The ruler first. */
async function othersHere(uid: string, d: ThroneDoc): Promise<{ uids: string[]; side: Side } | null> {
  const { ballots, blocks, fights } = await gameDb();
  const t = now();
  const ballot = await ballots.findOne({ _id: `${d._id}:${uid}` });
  const side = d.lawUid === uid ? "obey" : ballot?.side;
  if (!side) return null;
  const everyone = await shared(`online:${d._id}`, 1500, () => online(d._id));
  const others = everyone.filter((p) => p.uid !== uid && (p.side === other(side) || (side === "rebel" && p.uid === d.lawUid))).map((p) => p.uid);
  if (!others.length) return null;
  const [met, blocked, taken] = await Promise.all([
    fights.find({ day: d._id, $or: [{ a: uid }, { b: uid }] }).toArray(),
    blocks.find({ uids: uid }).toArray(),
    fights.find({ $or: [{ status: { $in: ["asked", "open"] } }, { end: "declined", endedAt: { $gt: t - PEACE_MS } }], day: d._id }).toArray(),
  ]);
  const not = new Set([...met.flatMap((f) => [f.a, f.b]), ...blocked.flatMap((b) => b.uids), ...taken.flatMap((f) => (f.status === "over" ? [f.b] : [f.a, f.b]))]);
  if (not.has(uid) && taken.some((f) => f.status !== "over" && seatOf(f, uid))) return null; // busy
  const uids = others.sort((x, y) => Number(y === d.lawUid) - Number(x === d.lawUid) || (x < y ? -1 : 1)).filter((u) => !not.has(u));
  return uids.length ? { uids, side: other(side) } : null;
}

/** What the viewer's screen should know: their argument, a question to them, or who is here. An offer already on the screen (`keep`) stays while it holds. */
export async function liveFor(uid: string, keep: unknown): Promise<Live | null> {
  await endSilent();
  const { fights } = await gameDb();
  const f = await fights.findOne(busy([uid]), { sort: { status: -1 } }); // open before asked
  if (f?.status === "open") return { kind: "open", id: f._id };
  if (f && f.b === uid) return { kind: "asked", id: f._id, who: (await persons([f.a]))(f.a), side: f.aSide };
  if (f) return null; // their own question is out
  const d = await today();
  const found = await othersHere(uid, d);
  if (!found) return null;
  const them = found.uids.find((u) => handle(u, d._id) === keep) ?? found.uids[0];
  return { kind: "offer", to: handle(them, d._id), who: (await persons([them]))(them), side: found.side };
}

/** Asks somebody who is here. If they just asked the same, it starts. */
export async function ask(uid: string, ip: string, to: unknown): Promise<FightView> {
  await limit(`ask:${uid}`, 15);
  await limit(`asks:${ip}`, 500);
  await endSilent();
  const d = await today();
  const { fights } = await gameDb();
  const theyAsked = async () => {
    const back = await fights.findOne({ day: d._id, status: "asked", b: uid });
    return back && handle(back.a, d._id) === to ? answer(uid, back._id, true) : null;
  };
  const joined = await theyAsked();
  if (joined) return joined;
  const found = await othersHere(uid, d);
  const them = found?.uids.find((u) => handle(u, d._id) === to);
  if (!found || !them) {
    const late = await theyAsked(); // in the meantime
    if (late) return late;
    throw new GameError(409, "They are busy right now.");
  }
  const t = now();
  const f: FightDoc = {
    _id: idOf(`fight:${d._id}:${[uid, them].sort().join(":")}`), day: d._id, law: d.law, a: uid, b: them, aSide: other(found.side),
    lines: [], turn: "a", status: "asked", last: t, touched: t, judged: 0, forA: 0,
  };
  try {
    await fights.insertOne(f);
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    return answer(uid, f._id, true); // both asked at the same moment
  }
  await here(uid);
  return view(f, uid);
}

export async function answer(uid: string, id: unknown, yes: boolean): Promise<FightView> {
  const { fights } = await gameDb();
  await endSilent();
  const t = now();
  const f = isId(id)
    ? await fights.findOneAndUpdate(
        { _id: id, b: uid, status: "asked" },
        { $set: yes ? { status: "open", last: t, touched: t } : { status: "over", end: "declined", endedAt: t, touched: t } },
        { returnDocument: "after" },
      )
    : null;
  if (!f) throw new GameError(409, "Too late, they moved on.");
  return view(f, uid);
}

/** The next line. */
export async function say(uid: string, id: unknown, input: unknown): Promise<FightView> {
  const text = checkLine(input, LINE_MAX);
  await limit(`say:${uid}`, 60);
  await endSilent();
  const { fights } = await gameDb();
  const f = isId(id) ? await fights.findOne({ _id: id, ...visible }) : null;
  const seat = f && seatOf(f, uid);
  if (!f || !seat) throw gone();
  if (f.status !== "open") throw new GameError(409, "This argument is over.");
  const t = now();
  const n = f.lines.length + 1;
  const last = n === 2 * LINES_EACH ? { status: "over" as const, end: "full" as const, endedAt: t } : {};
  const after =
    f.turn === seat &&
    (await fights.findOneAndUpdate(
      { _id: f._id, status: "open", turn: seat, lines: { $size: n - 1 }, ...visible },
      { $push: { lines: { by: seat, text, at: t } }, $set: { turn: flip(seat), last: t, touched: t, ...last } },
      { returnDocument: "after" },
    ));
  if (!after) throw new GameError(409, "Wait for their answer.");
  await Promise.all([record("argue", uid), here(uid)]);
  return view(after, uid);
}

/** Asked every moment by whoever has the argument on their screen. */
export async function live(uid: string, id: unknown, typing: boolean): Promise<FightView> {
  const { fights } = await gameDb();
  await Promise.all([endSilent(), here(uid)]);
  const f = isId(id) ? await fights.findOne({ _id: id, ...visible }) : null;
  const seat = f && seatOf(f, uid);
  if (!f || !seat) throw gone();
  if (typing && f.status === "open") {
    const t = now();
    await fights.updateOne({ _id: f._id, status: "open" }, { $set: { [`typing.${seat}`]: t, ...(f.turn === seat ? { last: t } : {}) } });
    if (f.turn === seat) f.last = t;
  }
  return view(f, uid);
}

/** Ends an argument: "I give up, you win", or leaving it, with or without never meeting them again. Before both have written nobody can win. */
export async function end(uid: string, id: unknown, how: unknown): Promise<FightView> {
  if (how !== "concede" && how !== "leave" && how !== "block") throw new GameError(400, "End it how?");
  const { fights, blocks } = await gameDb();
  await endSilent();
  const f = isId(id) ? await fights.findOne({ _id: id, ...visible }) : null;
  const seat = f && seatOf(f, uid);
  if (!f || !seat) throw gone();
  if (how === "block") {
    const uids = [f.a, f.b].sort();
    await blocks.updateOne({ _id: uids.join(":") }, { $set: { uids } }, { upsert: true });
    if (f.status === "over") return view(f, uid);
  }
  const t = now();
  const gaveUp = how === "concede" && f.lines.length > 1;
  const won = gaveUp ? { winner: flip(seat), wonAt: t } : {};
  const ended = await fights.findOneAndUpdate(
    { _id: f._id, status: { $ne: "over" }, ...visible },
    { $set: { status: "over", end: gaveUp ? "conceded" : "left", endedAt: t, touched: t, ...won } },
    { returnDocument: "after" },
  );
  if (!ended) throw new GameError(409, "This argument is over.");
  return view(ended, uid);
}

/** The argument the viewer is in right now. */
export async function ownFight(uid: string): Promise<FightView | null> {
  const { fights } = await gameDb();
  const f = await fights.findOne({ ...busy([uid]), status: "open" });
  return f && view(f, uid);
}

export async function views(docs: FightDoc[], uid: string | null): Promise<FightView[]> {
  const { verdicts, reactions } = await gameDb();
  const ids = uid ? docs.map((f) => `${f._id}:${uid}`) : [];
  const [who, judged, reacted] = await Promise.all([
    persons(docs.flatMap((f) => [f.a, f.b])),
    ids.length ? verdicts.find({ _id: { $in: ids } }).toArray() : [],
    ids.length ? reactions.find({ _id: { $in: ids } }).toArray() : [],
  ]);
  const t = now();
  return docs.map((f) => {
    const mine = seatOf(f, uid);
    const pick = judged.find((v) => v.fightId === f._id)?.pick ?? null;
    return {
      kind: "fight",
      id: f._id,
      v: f.touched,
      law: f.law,
      a: who(f.a),
      b: who(f.b),
      aSide: f.aSide,
      lines: f.lines.map(({ by, text }) => ({ by, text })),
      turn: f.turn,
      status: f.status,
      end: f.end ?? null,
      mine,
      typing: !!mine && f.turn !== mine && (f.typing?.[flip(mine)] ?? 0) > t - TYPING_MS,
      endsAt: f.last + (f.status === "asked" ? askMs() : silenceMs()),
      score: mine || pick ? { judged: f.judged, forA: f.forA, winner: f.winner ?? null } : null,
      pick,
      reaction: reacted.find((r) => r.item === f._id)?.emoji ?? null,
    };
  });
}
export const view = async (f: FightDoc, uid: string | null) => (await views([f], uid))[0];

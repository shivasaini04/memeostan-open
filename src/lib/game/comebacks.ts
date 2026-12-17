// Comebacks to the line of the other side, judged two at a time.

import { randomBytes } from "node:crypto";
import { cast, limit } from "./cast";
import { gameDb, isDuplicate, type ComebackDoc, type ThroneDoc } from "./db";
import { GameError } from "./errors";
import { checkLine, COMEBACK_MAX } from "./laws";
import { checkSide, findLaw, idOf, lawsOf, lineOf, MAIN, other } from "./lines";
import { ensurePlayer, here } from "./players";
import { pointsOf } from "./score";
import { persons } from "./standings";
import { record } from "./stats";
import { today } from "./throne";
import { now, startOf } from "./time";
import { HELP, RANK_FROM, type DuelView, type LawView, type Seat, type Side } from "./types";

const JESTER_UNTIL = 6; // with so many citizens on a line, the jester is silent
const FRONT_UNTIL = 10; // verdicts, after which others need the place at the front
const TRY = 40; // comebacks considered for one duel
const visible = { hidden: { $ne: true } };
const zero = { won: 0, lost: 0, jesterWon: 0, jesterLost: 0, n: 0, helped: 0 };

let filled = ""; // what this process last did
/** The jester's comebacks to every line of the day. Their ids are fixed, so each exists once. */
async function fillIn(d: ThroneDoc): Promise<void> {
  const { comebacks, throne } = await gameDb();
  const key = `${throne.dbName}:${d._id}:${d.law}:${d.defence}`;
  if (filled === key && (await comebacks.findOne({ day: d._id, uid: null }))) return;
  const docs = lawsOf(d).flatMap((law) =>
    (["obey", "rebel"] as const).flatMap((side) => {
      const line = lineOf(d, law, other(side));
      return line.jester.map((text): ComebackDoc => ({
        _id: idOf(`${d._id}:${line.text}:${text}`), day: d._id, law: law.law, side, line: line.text, lineUid: line.uid, uid: null, text, at: startOf(d._id), ...zero,
      }));
    }),
  );
  try {
    await comebacks.insertMany(docs, { ordered: false });
  } catch (err) {
    if (!isDuplicate(err)) throw err; // they are there
  }
  filled = key;
}

/** One comeback per law and citizen. On today's law the side is the one they voted for. */
export async function write(uid: string, ip: string, lawId: unknown, sideInput: unknown, input: unknown): Promise<void> {
  const text = checkLine(input, COMEBACK_MAX);
  const d = await today();
  const law = findLaw(d, lawId);
  const { ballots, comebacks } = await gameDb();
  const ballot = await ballots.findOne({ _id: `${d._id}:${uid}` });
  const ruled = d.lawUid === uid;
  if (!ballot && !ruled) throw new GameError(403, "Vote on today's law first.");
  const side = law.id !== MAIN ? checkSide(sideInput) : ruled ? "obey" : ballot!.side;
  await limit(`write:${uid}`, 20);
  await limit(`writes:${ip}`, 200);
  await ensurePlayer(uid);
  const line = lineOf(d, law, other(side));
  try {
    await comebacks.insertOne({
      _id: randomBytes(12).toString("hex"), day: d._id, law: law.law, side, line: line.text, lineUid: line.uid, uid, text, at: now(), ...zero,
    });
  } catch (err) {
    if (isDuplicate(err)) throw new GameError(409, "You already have a comeback to this law.");
    throw err;
  }
  await Promise.all([record("write", uid), here(uid)]);
}

const pairId = (x: string, y: string) => (x < y ? `${x}-${y}` : `${y}-${x}`);
export const isDuel = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{24}-[a-f0-9]{24}$/.test(id) && id.slice(0, 24) < id.slice(25);
const same = (x: ComebackDoc, y: ComebackDoc) => x.day === y.day && x.law === y.law && x.side === y.side && x.line === y.line;

/** Groups by line. Below six citizens the jester fills a line up, with three at most. */
function byLine(docs: ComebackDoc[]): ComebackDoc[][] {
  const groups = new Map<string, ComebackDoc[]>();
  for (const c of docs) {
    const key = JSON.stringify([c.law, c.side, c.line]);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].map((all) => {
    const citizens = all.filter((c) => c.uid);
    const jester = all.filter((c) => !c.uid).sort((x, y) => (x._id < y._id ? -1 : 1));
    return [...citizens, ...jester.slice(0, Math.max(0, JESTER_UNTIL - citizens.length))];
  });
}

/** Today's laws with both lines and the viewer's comebacks. */
export async function lawViews(d: ThroneDoc, uid: string | null): Promise<LawView[]> {
  await fillIn(d);
  const { comebacks } = await gameDb();
  const laws = lawsOf(d);
  const mine = uid ? await comebacks.find({ day: d._id, uid, ...visible }).toArray() : [];
  const around = mine.length
    ? await comebacks.find({ day: d._id, line: { $in: mine.map((c) => c.line) }, ...visible }).sort({ n: -1 }).limit(200).toArray()
    : [];
  const groups = byLine(around);
  const who = await persons([d.lawUid]);
  return laws.map((law) => {
    const view = (side: Side) => {
      const { text, uid: by } = lineOf(d, law, side);
      const person = by && who(by, d.lawBy ?? undefined);
      return { text, by: person ? { name: person.name, face: person.face } : null };
    };
    const own = mine.find((c) => c.law === law.law);
    const rival = own && groups.find((g) => g.some((c) => c._id === own._id))?.find((c) => c._id !== own._id);
    return {
      ...law,
      lines: { obey: view("obey"), rebel: view("rebel") },
      mine: own
        ? {
            id: own._id, at: own.at, side: own.side, text: own.text, wins: own.won + own.jesterWon, losses: own.lost + own.jesterLost,
            helped: own.helped, duel: rival ? pairId(own._id, rival._id) : null,
          }
        : null,
    };
  });
}

/**
 * The next duels. First what this citizen has not seen: comebacks at the front, then new
 * ones, then the rest, those with the fewest verdicts first, each against one of similar strength. Never
 * their own and never the same pair twice. `skip` is what their screen already holds.
 */
export async function nextDuels(uid: string, skip: string[], count: number): Promise<DuelView[]> {
  const d = await today();
  await fillIn(d);
  const { comebacks, duels, picks, reports, blocks } = await gameDb();
  const since = { uid, at: { $gte: startOf(d._id) } };
  const [docs, met, done, reported, blocked] = await Promise.all([
    comebacks.find({ day: d._id, ...visible }).sort({ n: 1, at: -1 }).limit(400).toArray(),
    duels.find({ day: d._id }).sort({ judged: -1 }).limit(1000).toArray(),
    picks.find(since).project<{ duel: string }>({ duel: 1 }).toArray(),
    reports.distinct("item", { ...since, kind: "comeback" }),
    blocks.find({ uids: uid }).toArray(),
  ]);
  const judged = new Map(met.map((x) => [x._id, x.judged]));
  const used = new Set([...done.map((x) => x.duel), ...skip.filter(isDuel)]);
  const seen = new Map<string, number>();
  const recent = new Set(skip.filter(isDuel).flatMap((id) => id.split("-"))); // still fresh in their mind
  const see = (id: string) => id.split("-").forEach((c) => seen.set(c, (seen.get(c) ?? 0) + 1));
  used.forEach(see);
  const enemies = new Set(blocked.flatMap((b) => b.uids).filter((u) => u !== uid));
  const groups = byLine(docs).map((g) => g.filter((c) => c.uid !== uid && !reported.includes(c._id) && !(c.uid && enemies.has(c.uid))));

  const luck = () => Math.random() / 2;
  const share = (c: ComebackDoc) => (pointsOf(c) + 1) / (c.n + 2);
  const place = (c: ComebackDoc) =>
    8 * (seen.get(c._id) ?? 0) + (recent.has(c._id) ? 6 : 0) + (c.uid ? 0 : 20) + (c.helped >= HELP && c.n < FRONT_UNTIL ? c.n * 0.3 : c.n < RANK_FROM ? 3 + c.n * 0.3 : 6 + Math.min(c.n, 50) / 50) + luck();
  const fit = (x: ComebackDoc, y: ComebackDoc) =>
    4 * (seen.get(y._id) ?? 0) + (recent.has(y._id) ? 6 : 0) + 2 * Math.abs(share(x) - share(y)) + (y.uid ? 0 : 0.7) - Math.min(judged.get(pairId(x._id, y._id)) ?? 0, 4) / 4 + luck();

  const next: [ComebackDoc, ComebackDoc][] = [];
  let last = "";
  while (next.length < count) {
    const first = groups.flat().map((c) => ({ c, cost: place(c) + (c.law === last ? 1000 : 0) })).sort((x, y) => x.cost - y.cost);
    let pair: [ComebackDoc, ComebackDoc] | null = null;
    let least = Infinity;
    let tried = 0;
    for (const { c, cost } of first) {
      if (tried === TRY) break;
      const rivals = groups.find((g) => g.includes(c))!.filter((y) => y !== c && !used.has(pairId(c._id, y._id)));
      if (!rivals.length) continue;
      tried++;
      const [best] = rivals.map((r) => ({ r, cost: cost + fit(c, r) })).sort((x, y) => x.cost - y.cost);
      if (best.cost < least) {
        least = best.cost;
        pair = [c, best.r];
      }
    }
    if (!pair) break;
    const id = pairId(pair[0]._id, pair[1]._id);
    used.add(id);
    see(id);
    id.split("-").forEach((c) => recent.add(c));
    last = pair[0].law;
    next.push(pair);
  }
  return views(next, uid);
}

async function find(id: unknown): Promise<[ComebackDoc, ComebackDoc] | null> {
  if (!isDuel(id)) return null;
  const { comebacks } = await gameDb();
  const docs = await comebacks.find({ _id: { $in: id.split("-") }, ...visible }).sort({ _id: 1 }).toArray();
  return docs.length === 2 && same(docs[0], docs[1]) ? [docs[0], docs[1]] : null;
}

/** One duel for its own page, or null. */
export async function getDuel(id: unknown, uid: string | null): Promise<DuelView | null> {
  const pair = await find(id);
  return pair && (await views([pair], uid))[0];
}

async function views(pairs: [ComebackDoc, ComebackDoc][], uid: string | null): Promise<DuelView[]> {
  const { duels, picks, reactions } = await gameDb();
  const sorted = pairs.map(([x, y]): [ComebackDoc, ComebackDoc] => (x._id < y._id ? [x, y] : [y, x]));
  const ids = sorted.map(([a, b]) => `${a._id}-${b._id}`);
  const [who, counts, own, sent] = await Promise.all([
    persons(sorted.flatMap(([a, b]) => [a.uid, b.uid, a.lineUid])),
    duels.find({ _id: { $in: ids } }).toArray(),
    uid ? picks.find({ _id: { $in: ids.map((id) => `${id}:${uid}`) } }).toArray() : [],
    uid ? reactions.find({ _id: { $in: sorted.flat().map((c) => `${c._id}:${uid}`) } }).toArray() : [],
  ]);
  return sorted.map(([a, b], i) => {
    const pick = own.find((p) => p.duel === ids[i])?.pick ?? null;
    const mine = !uid ? null : a.uid === uid ? "a" : b.uid === uid ? "b" : null;
    const open = !!(pick || mine); // until then nobody learns who wrote what
    const option = (c: ComebackDoc) => ({
      text: c.text,
      told: open ? { who: c.uid ? who(c.uid) : null, wins: c.won + c.jesterWon, losses: c.lost + c.jesterLost } : null,
    });
    const by = a.lineUid && who(a.lineUid);
    const { judged = 0, forA = 0 } = counts.find((x) => x._id === ids[i]) ?? {};
    const picked = pick === "a" ? a : b;
    return {
      kind: "duel", id: ids[i], law: a.law, line: { text: a.line, by: by ? { name: by.name, face: by.face } : null }, side: a.side,
      a: option(a), b: option(b), mine, pick, score: open ? { judged, forA } : null,
      reaction: (pick && sent.find((r) => r.item === picked._id)?.emoji) || null,
    };
  });
}

/** Which is funnier: one tap, once per pair and citizen, final, never with one's own. */
export async function judgeDuel(uid: string, ip: string, id: unknown, pick: Seat): Promise<DuelView> {
  await today(); // a day that is over is settled before anything more is counted
  const pair = await find(id);
  if (!pair) throw new GameError(404, "That comeback is gone.");
  const [a, b] = pair;
  if (a.uid === uid || b.uid === uid) throw new GameError(403, "One of these is yours.");
  await limit(`judge:${uid}`, 250);
  await limit(`judges:${ip}`, 2000);
  const { comebacks, duels, picks } = await gameDb();
  const duel = id as string;
  const [winner, loser] = pick === "a" ? [a, b] : [b, a];
  await limit(`win:${winner._id}:${ip}`, 60); // one network cannot carry a comeback to the throne
  await cast(
    picks,
    { duel },
    { _id: `${duel}:${uid}`, duel, uid, ip, pick, winner: winner._id, loser: loser._id, at: now() },
    "You already judged these two.",
  );
  await Promise.all([
    duels.updateOne({ _id: duel }, { $inc: { judged: 1, forA: pick === "a" ? 1 : 0 }, $setOnInsert: { day: a.day } }, { upsert: true }).catch(async (err) => {
      if (!isDuplicate(err)) throw err; // two first verdicts at once
      await duels.updateOne({ _id: duel }, { $inc: { judged: 1, forA: pick === "a" ? 1 : 0 } });
    }),
    comebacks.updateOne({ _id: winner._id }, { $inc: { n: 1, [loser.uid ? "won" : "jesterWon"]: 1 } }),
    comebacks.updateOne({ _id: loser._id }, { $inc: { n: 1, [winner.uid ? "lost" : "jesterLost"]: 1 } }),
    help(uid),
    ensurePlayer(uid),
    record("judge", uid),
  ]);
  return (await getDuel(duel, uid)) ?? (() => { throw new GameError(404, "That comeback is gone."); })();
}

/** Whoever judges helps their own latest comeback to the front. */
async function help(uid: string): Promise<void> {
  const { comebacks } = await gameDb();
  const { _id: day } = await today();
  const own = await comebacks.findOneAndUpdate(
    { uid, day, helped: { $lt: HELP } },
    { $inc: { helped: 1 } },
    { sort: { at: -1 }, returnDocument: "after" },
  );
  if (own && own.helped >= HELP) await comebacks.updateOne({ _id: own._id }, { $set: { frontAt: now() } });
}

/** Whether others put something at the front of the queue since then. */
export async function isFresh(uid: string, since: number): Promise<boolean> {
  const { comebacks } = await gameDb();
  const { _id: day } = await today();
  return !!(await comebacks.findOne({ day, uid: { $type: "string", $ne: uid }, $or: [{ at: { $gt: since } }, { frontAt: { $gt: since } }], ...visible }));
}

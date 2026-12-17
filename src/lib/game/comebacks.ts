// Comebacks to the line of the other side, judged two at a time.

import { randomBytes } from "node:crypto";
import { cast, limit } from "./cast";
import { gameDb, isDuplicate, type ComebackDoc, type DuelDoc, type ThroneDoc } from "./db";
import { GameError } from "./errors";
import { checkLine, COMEBACK_MAX } from "./laws";
import { checkSide, findLaw, idOf, lawsOf, lineOf, MAIN, other } from "./lines";
import { ensurePlayer, here } from "./players";
import { pointsOf } from "./score";
import { shared } from "./shared";
import { persons } from "./standings";
import { record } from "./stats";
import { today } from "./throne";
import { now, startOf } from "./time";
import { JUDGING_MS } from "./timing";
import { HELP, RANK_FROM, type DuelView, type LawView, type Met, type Seat, type Side } from "./types";

const JESTER_UNTIL = 6; // with so many citizens on a line, the jester is silent
const FRONT_UNTIL = 10; // verdicts, after which others need the place at the front
const TRY = 40; // comebacks considered for one duel
// What it costs to bring the same line again 1, 2, 3 or 4 cards later.
const SPACING = [90, 24, 8, 4];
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

/** The day's comebacks, those with the fewest verdicts first, and its duels. */
const pool = (d: ThroneDoc): Promise<{ docs: ComebackDoc[]; met: DuelDoc[] }> =>
  shared(`pool:${d._id}:${d.law}`, 1500, async () => {
    await fillIn(d);
    const { comebacks, duels } = await gameDb();
    const [docs, met] = await Promise.all([
      comebacks.find({ day: d._id, ...visible }).sort({ n: 1, at: -1 }).limit(400).toArray(),
      duels.find({ day: d._id }).sort({ judged: -1 }).limit(1000).toArray(),
    ]);
    return { docs, met };
  });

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
  await limit(`writes:${ip}`, 1000);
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
  const { comebacks } = await gameDb();
  const laws = lawsOf(d);
  const mine = uid ? await comebacks.find({ day: d._id, uid, ...visible }).toArray() : [];
  const groups = mine.length ? byLine((await pool(d)).docs) : [];
  const [who, met] = await Promise.all([persons([d.lawUid]), latestMet(mine)]);
  return laws.map((law) => {
    const view = (side: Side) => {
      const { text, uid: by } = lineOf(d, law, side);
      const person = by && who(by, d.lawBy ?? undefined);
      return { text, by: person ? { name: person.name, face: person.face } : null };
    };
    const own = mine.find((c) => c.law === law.law);
    const rivals = own ? (groups.find((g) => same(g[0], own)) ?? []).filter((c) => c._id !== own._id) : [];
    const rival = rivals.findLast((c) => c.uid) ?? rivals[0]; // the one with the most verdicts
    return {
      ...law,
      lines: { obey: view("obey"), rebel: view("rebel") },
      mine: own
        ? {
            id: own._id, at: own.at, side: own.side, text: own.text, wins: own.won + own.jesterWon, losses: own.lost + own.jesterLost,
            helped: own.helped, duel: rival ? pairId(own._id, rival._id) : null,
            won: met(own._id, "winner"), lost: met(own._id, "loser"),
          }
        : null,
    };
  });
}

/** The latest comeback that each of these beat, and the latest that beat it. Hidden ones are left out. */
async function latestMet(mine: ComebackDoc[]): Promise<(id: string, as: "winner" | "loser") => Met | null> {
  const { comebacks, picks } = await gameDb();
  const latest = async (id: string, as: "winner" | "loser") =>
    (await picks.find(as === "winner" ? { winner: id } : { loser: id }).sort({ at: -1 }).limit(5).toArray()).map((p) => ({ id, as, duel: p.duel, rival: as === "winner" ? p.loser : p.winner }));
  const all = (
    await Promise.all(mine.flatMap((c) => [c.won + c.jesterWon ? latest(c._id, "winner") : [], c.lost + c.jesterLost ? latest(c._id, "loser") : []]))
  ).flat();
  const rivals = all.length ? await comebacks.find({ _id: { $in: all.map((x) => x.rival) }, ...visible }).toArray() : [];
  const who = await persons(rivals.map((c) => c.uid));
  return (id, as) => {
    for (const x of all) {
      const c = x.id === id && x.as === as && rivals.find((r) => r._id === x.rival);
      if (c) return { duel: x.duel, who: c.uid ? who(c.uid) : null, text: c.text };
    }
    return null;
  };
}

/** The last two citizens who judged lately. */
async function lastJudges(): Promise<string[]> {
  const { picks } = await gameDb();
  const at = { $gt: now() - JUDGING_MS };
  const last = await picks.findOne({ at }, { sort: { at: -1 } });
  const before = last && (await picks.findOne({ at, uid: { $ne: last.uid } }, { sort: { at: -1 } }));
  return [last, before].flatMap((p) => p?.uid ?? []);
}
/** Whether somebody else is judging right now. */
export const isJudged = async (uid: string | null): Promise<boolean> => (await shared("judges", 2000, lastJudges)).some((u) => u !== uid);

/**
 * The next duels, until there is nothing new to this citizen. First pairs of which they have
 * seen neither, then whatever is left over against one they have seen; never their own. Among
 * those, comebacks at the front come first, then new ones, then those with the fewest verdicts,
 * each against one of similar strength, and the same line not soon again.
 * `skip` is what their screen showed last and still holds, in that order.
 */
export async function nextDuels(uid: string, skip: string[], count: number): Promise<DuelView[]> {
  const d = await today();
  const { picks, reports, blocks } = await gameDb();
  const since = { uid, at: { $gte: startOf(d._id) } };
  const [{ docs, met }, done, reported, blocked] = await Promise.all([
    pool(d),
    picks.find(since).project<{ duel: string; winner: string }>({ duel: 1, winner: 1 }).sort({ at: 1 }).toArray(),
    reports.distinct("item", { ...since, kind: "comeback" }),
    blocks.find({ uids: uid }).toArray(),
  ]);
  const judged = new Map(met.map((x) => [x._id, x.judged]));
  const before = [...new Set([...done.map((x) => x.duel), ...skip.filter(isDuel)])].sort((x, y) => skip.indexOf(x) - skip.indexOf(y));
  const used = new Set(before);
  const seen = new Map<string, number>();
  const see = (id: string) => id.split("-").forEach((c) => seen.set(c, (seen.get(c) ?? 0) + 1));
  before.forEach(see);
  const recent = new Set(before.slice(-8).flatMap((id) => id.split("-"))); // still fresh in their mind
  const liked = new Set(done.map((x) => x.winner));
  const enemies = new Set(blocked.flatMap((b) => b.uids).filter((u) => u !== uid));
  const groups = byLine(docs).map((g) => g.filter((c) => c.uid !== uid && !reported.includes(c._id) && !(c.uid && enemies.has(c.uid))));

  const luck = () => Math.random() / 2;
  const share = (c: ComebackDoc) => (pointsOf(c) + 1) / (c.n + 2);
  const lineOfDoc = (c: ComebackDoc) => `${c.law} ${c.side}`;
  const lines = new Map(docs.map((c) => [c._id, lineOfDoc(c)]));
  const trail = before.flatMap((id) => lines.get(id.slice(0, 24)) ?? []);
  const spacing = (c: ComebackDoc) => {
    const ago = [...trail].reverse().indexOf(lineOfDoc(c));
    return (SPACING[ago] ?? 0) + (trail.at(-1)?.startsWith(`${c.law} `) ? 20 : 0);
  };
  const place = (c: ComebackDoc) =>
    (c.uid ? 0 : 20) + (c.helped >= HELP && c.n < FRONT_UNTIL ? c.n * 0.3 : c.n < RANK_FROM ? 3 + c.n * 0.3 : 6 + Math.min(c.n, 50) / 50) + luck();
  const fit = (x: ComebackDoc, y: ComebackDoc) =>
    (seen.has(y._id) ? 100 * seen.get(y._id)! + (recent.has(y._id) ? 6 : 0) - (liked.has(y._id) ? 2 : 0) : 0)
    + 2 * Math.abs(share(x) - share(y)) + (y.uid ? 0 : 0.7) - Math.min(judged.get(pairId(x._id, y._id)) ?? 0, 4) / 4 + luck();

  const next: [ComebackDoc, ComebackDoc][] = [];
  while (next.length < count) {
    // One of the two is always new to them. The candidates with a new rival are tried first.
    const unseen = new Map(groups.map((g) => [g, g.filter((c) => !seen.has(c._id))]));
    const first = groups
      .flatMap((g) => unseen.get(g)!.map((c) => ({ c, g, cost: place(c) + spacing(c) + (unseen.get(g)!.length > 1 ? 0 : 100) })))
      .sort((x, y) => x.cost - y.cost);
    let pair: [ComebackDoc, ComebackDoc] | null = null;
    let least = Infinity;
    for (const { c, g, cost } of first.slice(0, TRY)) {
      for (const y of g) {
        if (y === c || used.has(pairId(c._id, y._id))) continue;
        const all = cost + fit(c, y);
        if (all < least) {
          least = all;
          pair = [c, y];
        }
      }
    }
    if (!pair) break;
    const id = pairId(pair[0]._id, pair[1]._id);
    used.add(id);
    see(id);
    id.split("-").forEach((c) => recent.add(c));
    trail.push(lineOfDoc(pair[0]));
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
  await limit(`judges:${ip}`, 10_000);
  const { comebacks, duels, picks } = await gameDb();
  const duel = id as string;
  const [winner, loser] = pick === "a" ? [a, b] : [b, a];
  if (winner.uid) await limit(`win:${winner._id}:${ip}`, 150); // one network cannot carry a comeback to the throne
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
  const { docs } = await pool(await today());
  return docs.some((c) => c.uid && c.uid !== uid && (c.at > since || (c.frontAt ?? 0) > since));
}

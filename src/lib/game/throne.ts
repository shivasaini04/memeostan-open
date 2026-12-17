// Who rules each day. There is one g_throne document per UTC day, made on the first
// read of that day from the votes of the day before. Its _id is the day, so when
// many requests settle a day at once, one draw is stored and everyone reads that one.

import { gameDb, isDuplicate, type BallotDoc, type RivalDoc, type ThroneDoc } from "./db";
import { palaceLaw } from "./laws";
import { ensurePlayer } from "./players";
import { liking } from "./score";
import { DAY_MS, dayAfter, dayOf, now, startOf } from "./time";

/** Below this many votes in a day, the ruler stays whatever the split. */
export function minVotes(): number {
  const n = Number(process.env.MEMEOSTAN_MIN_VOTES);
  return Number.isInteger(n) && n > 0 ? n : 3;
}

export async function count(day: string): Promise<{ obey: number; rebel: number }> {
  const { ballots } = await gameDb();
  const [obey, rebel] = await Promise.all([
    ballots.countDocuments({ day, side: "obey" }),
    ballots.countDocuments({ day, side: "rebel" }),
  ]);
  return { obey, rebel };
}

/** Today's law is the ruler's own, so the vote can remove them. */
export const atStake = (d: ThroneDoc) => !!d.rulerUid && d.lawUid === d.rulerUid;

/** Today, after settling any days that ended since the last visit. */
export async function today(): Promise<ThroneDoc> {
  const { throne } = await gameDb();
  for (;;) {
    const day = dayOf(now());
    const latest = await throne.findOne({}, { sort: { _id: -1 } });
    if (latest && latest._id >= day) return latest;
    const next = latest ? await close(latest, day) : await adopt(day);
    try {
      await throne.insertOne(next);
    } catch (err) {
      if (!isDuplicate(err)) throw err; // another request settled it; read theirs
    }
  }
}

/** Ends a day: works out who rules the next one, and under which law. */
async function close(d: ThroneDoc, current: string): Promise<ThroneDoc> {
  const { laws, ballots } = await gameDb();
  const day = dayAfter(d._id);
  const { obey, rebel } = await count(d._id);
  const written = d.rulerUid ? await laws.findOne({ _id: day, uid: d.rulerUid }) : null;

  let end: NonNullable<ThroneDoc["last"]>["end"];
  if (!d.rulerUid) end = "drawn";
  else if (atStake(d) && rebel > obey && obey + rebel >= minVotes()) end = "revolt";
  else if (!written?.text && !d.partial) end = "asleep";
  else if (!atStake(d)) end = "safe";
  else end = rebel > obey ? "few" : "held";

  const last = { obey, rebel, end, rulerUid: d.rulerUid, ruler: d.rulerName };
  if (end !== "revolt" && end !== "asleep" && end !== "drawn") {
    return {
      _id: day,
      rulerUid: d.rulerUid,
      rulerName: d.rulerName,
      since: d.since,
      ...(written?.text ? { law: written.text, lawBy: d.rulerName, lawUid: d.rulerUid } : palace(day)),
      last: { ...last, nextUid: d.rulerUid, next: d.rulerName },
    };
  }

  // The throne is free. The best rival law becomes the law and its writer the ruler;
  // without one a random voter rules, whichever side they took, under a palace law.
  // A fallen ruler's law for tomorrow falls with them.
  const since = startOf(day);
  const won = await bestRival(d._id, d.rulerUid);
  let nextUid = won?.uid ?? null;
  if (!won) {
    const [drawn] = await ballots
      .aggregate<BallotDoc>([{ $match: { day: d._id, uid: { $ne: d.rulerUid } } }, { $sample: { size: 1 } }])
      .toArray();
    nextUid = drawn?.uid ?? null;
  }
  // Still empty and nobody came: nothing can have happened until today.
  if (!nextUid && !d.rulerUid) return { _id: current, rulerUid: null, rulerName: "", since: startOf(current), ...palace(current) };

  const next = nextUid ? (await ensurePlayer(nextUid)).name : "";
  return {
    _id: day,
    rulerUid: nextUid,
    rulerName: next,
    since,
    ...(won ? { law: won.text, lawBy: next, lawUid: won.uid, lawId: won._id } : palace(day)),
    last: { ...last, nextUid, next, byLaw: !!won },
  };
}

const MIN_JUDGMENTS = 3;

/** The day's best liked citizen law that people can still see, not by `except`. */
async function bestRival(day: string, except: string | null): Promise<RivalDoc | null> {
  const { rivals } = await gameDb();
  const laws = await rivals
    .find({ day, hidden: { $ne: true }, uid: { $ne: except ?? "" }, judged: { $gte: MIN_JUDGMENTS }, obey: { $gte: 1 } })
    .sort({ at: 1, _id: 1 })
    .toArray();
  // Only a better law replaces an earlier one, so ties go to the earliest.
  return laws.reduce<RivalDoc | null>(
    (best, law) => (best && liking(best.obey, best.judged) >= liking(law.obey, law.judged) ? best : law),
    null,
  );
}

const palace = (day: string) => ({ law: palaceLaw(day), lawBy: null, lawUid: null });

/**
 * The very first day. If the database is from before daily votes, its latest ruler
 * stays on the throne and what rulers wrote for today and tomorrow still stands.
 * Today is not a whole day under the new rules, so they cannot fall asleep tonight.
 */
async function adopt(day: string): Promise<ThroneDoc> {
  const { oldReigns, laws } = await gameDb();
  const reign = await oldReigns.findOne({}, { sort: { week: -1, seq: -1 } });
  const law = await laws.findOne({ _id: day, text: { $exists: true } });
  const author = law?.reignId ? await oldReigns.findOne({ _id: law.reignId }) : null;
  if (reign?.rulerUid) {
    await laws.updateOne({ _id: dayAfter(day), reignId: reign._id }, { $set: { uid: reign.rulerUid } });
  }
  return {
    _id: day,
    rulerUid: reign?.rulerUid ?? null,
    rulerName: reign?.rulerName ?? "",
    since: reign?.rulerUid ? reign.startedAt : startOf(day),
    partial: true,
    ...(law?.text ? { law: law.text, lawBy: law.by, lawUid: author?.rulerUid ?? null } : palace(day)),
  };
}

/** Admin: this player rules from now on. Today's law stays, so votes already cast keep their meaning. */
export async function enthrone(uid: string): Promise<void> {
  const { throne } = await gameDb();
  const { name } = await ensurePlayer(uid);
  const d = await today();
  await throne.updateOne(
    { _id: d._id, rulerUid: { $ne: uid } },
    { $set: { rulerUid: uid, rulerName: name, since: now(), partial: true, crowned: true } },
  );
}

/** 1 on the first day of the rule. */
export const ruleDay = (d: ThroneDoc) => Math.max(1, (startOf(d._id) - startOf(dayOf(d.since))) / DAY_MS + 1);

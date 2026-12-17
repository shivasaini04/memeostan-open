// Reports by citizens, and what an admin can do about them.

import { limit } from "./cast";
import { gameDb, isDuplicate, type ReportKind } from "./db";
import { GameError } from "./errors";
import { palaceLaw } from "./laws";
import { forgetRace } from "./standings";
import { now } from "./time";

const HIDE_AT = 3; // different citizens, each on a different network

function target(kind: unknown, id: unknown): { kind: ReportKind; id: string } {
  if ((kind !== "comeback" && kind !== "fight" && kind !== "today") || typeof id !== "string") throw new GameError(400, "Report what?");
  return { kind, id };
}

/** Whether this citizen may report it: it is there, and not theirs. The palace cannot be reported. */
async function check({ kind, id }: { kind: ReportKind; id: string }, uid: string): Promise<void> {
  const { comebacks, fights, throne } = await gameDb();
  const there = { _id: id, hidden: { $ne: true } };
  const f = kind === "fight" ? await fights.findOne(there) : null;
  const c = kind === "comeback" ? await comebacks.findOne({ ...there, uid: { $type: "string" } }) : null;
  const d = kind === "today" ? await throne.findOne({ _id: id, lawBy: { $ne: null } }) : null;
  if (!f && !c && !d) throw new GameError(404, "That is gone already.");
  if (d?.lawUid === uid || c?.uid === uid) throw new GameError(403, "You wrote that.");
}

export async function report(uid: string, ip: string, kindOf: unknown, idOf: unknown): Promise<void> {
  const it = target(kindOf, idOf);
  await check(it, uid);
  await limit(`report:${ip}`, 30);
  const { comebacks, reports, fights, throne } = await gameDb();
  try {
    await reports.insertOne({ _id: `${it.kind}:${it.id}:${uid}`, kind: it.kind, item: it.id, uid, ip, at: now() });
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    return; // once is enough
  }
  // Each citizen reports once, so three networks also mean three citizens.
  if ((await reports.distinct("ip", { kind: it.kind, item: it.id })).length < HIDE_AT) return;
  const open = { _id: it.id, cleared: { $ne: true } };
  if (it.kind === "today") await throne.updateOne(open, { $set: { flagged: true } });
  else if (it.kind === "comeback") await comebacks.updateOne(open, { $set: { hidden: true } });
  else await fights.updateOne(open, { $set: { hidden: true } });
  forgetRace();
}

export interface Reported {
  kind: ReportKind;
  id: string;
  text: string;
  reports: number;
  networks: number;
  status: "visible" | "hidden" | "flagged"; // flagged: the law in force, still up
  cleared: boolean;
}

/** Everything reported and not deleted, most reported first. */
export async function listReported(): Promise<Reported[]> {
  const { comebacks, reports, fights, throne } = await gameDb();
  const rows = await reports
    .aggregate<{ _id: { kind: ReportKind; item: string }; n: number; ips: string[] }>([
      { $group: { _id: { kind: "$kind", item: "$item" }, n: { $sum: 1 }, ips: { $addToSet: "$ip" } } },
      { $sort: { n: -1 } },
      { $limit: 200 },
    ])
    .toArray();
  const items = await Promise.all(
    rows.map(async ({ _id: { kind, item: id }, n, ips }): Promise<Reported | null> => {
      const common = { kind, id, reports: n, networks: ips.length };
      if (kind === "today") {
        const d = await throne.findOne({ _id: id });
        return d && { ...common, text: [d.law, d.defence].filter(Boolean).join(" / "), status: d.flagged ? "flagged" : "visible", cleared: !!d.cleared };
      }
      const c = kind === "comeback" ? await comebacks.findOne({ _id: id, deleted: { $ne: true } }) : null;
      const f = kind === "fight" ? await fights.findOne({ _id: id, deleted: { $ne: true } }) : null;
      const doc = c ?? f;
      return doc && { ...common, text: c ? c.text : f!.lines.map((l) => l.text).join(" / "), status: doc.hidden ? "hidden" : "visible", cleared: !!doc.cleared };
    }),
  );
  return items.filter((item) => item !== null);
}

/** Admin: back for everyone, and reports can no longer hide it. */
export async function restore(kindOf: unknown, idOf: unknown): Promise<void> {
  const { kind, id } = target(kindOf, idOf);
  const { comebacks, fights, throne } = await gameDb();
  const there = { _id: id, deleted: { $ne: true } };
  const back = { $set: { cleared: true }, $unset: { hidden: "" as const } };
  const { matchedCount } =
    kind === "today"
      ? await throne.updateOne({ _id: id }, { $set: { cleared: true }, $unset: { flagged: "" } })
      : kind === "comeback" ? await comebacks.updateOne(there, back) : await fights.updateOne(there, back);
  if (!matchedCount) throw new GameError(404, "No such item.");
  forgetRace();
}

/**
 * Admin: gone for good. A comeback or an argument leaves an empty, hidden record that
 * counts for nothing. A law in force is replaced by a palace law, and the comebacks to
 * its line go too; the votes stay, but the ruler is no longer at stake for it.
 */
export async function remove(kindOf: unknown, idOf: unknown): Promise<void> {
  const { kind, id } = target(kindOf, idOf);
  const { comebacks, fights, reactions, reports, throne } = await gameDb();
  const there = { _id: id, deleted: { $ne: true } };
  const dead = { hidden: true, deleted: true };
  let found = 0;
  if (kind === "today") {
    const d = await throne.findOneAndUpdate(
      { _id: id, lawBy: { $ne: null } },
      { $set: { law: palaceLaw(id), lawBy: null, lawUid: null }, $unset: { flagged: "", defence: "" } },
    );
    if (d) await comebacks.updateMany({ day: id, law: d.law }, { $set: { hidden: true } });
    found = d ? 1 : 0;
  } else if (kind === "comeback") found = (await comebacks.updateOne(there, { $set: { ...dead, text: "" } })).matchedCount;
  else found = (await fights.updateOne(there, { $set: { ...dead, lines: [], status: "over", touched: now() }, $unset: { winner: "" } })).matchedCount;
  if (!found) throw new GameError(404, "No such item.");
  await Promise.all([reports.deleteMany({ kind, item: id }), reactions.deleteMany({ item: id })]);
  forgetRace();
}

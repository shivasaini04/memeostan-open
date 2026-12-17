// Reports by citizens, and what an admin can do about them.

import { limit } from "./cast";
import { gameDb, isDuplicate, type ReportKind } from "./db";
import { GameError } from "./errors";
import { palaceLaw } from "./laws";
import { forgetRace } from "./standings";
import { now } from "./time";

const HIDE_AT = 3; // different citizens, each on a different network

function target(kind: unknown, id: unknown): { kind: ReportKind; id: string } {
  if ((kind !== "fight" && kind !== "today") || typeof id !== "string") throw new GameError(400, "Report what?");
  return { kind, id };
}

/** Whether this citizen may report it: it is there, and not all of it is theirs. */
async function check({ kind, id }: { kind: ReportKind; id: string }, uid: string): Promise<void> {
  const { fights, throne } = await gameDb();
  const f = kind === "fight" ? await fights.findOne({ _id: id, hidden: { $ne: true } }) : null;
  const d = kind === "today" ? await throne.findOne({ _id: id, lawBy: { $ne: null } }) : null; // palace laws cannot be reported
  if (!f && !d) throw new GameError(404, "That is gone already.");
  if (d?.lawUid === uid || (f?.a === uid && !f.b)) throw new GameError(403, "You wrote that.");
}

export async function report(uid: string, ip: string, kindOf: unknown, idOf: unknown): Promise<void> {
  const it = target(kindOf, idOf);
  await check(it, uid);
  await limit(`report:${ip}`, 30);
  const { reports, fights, throne } = await gameDb();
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
  const { reports, fights, throne } = await gameDb();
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
        return d && { ...common, text: d.law, status: d.flagged ? "flagged" : "visible", cleared: !!d.cleared };
      }
      const doc = await fights.findOne({ _id: id, deleted: { $ne: true } });
      return doc && { ...common, text: doc.lines.map((l) => l.text).join(" / "), status: doc.hidden ? "hidden" : "visible", cleared: !!doc.cleared };
    }),
  );
  return items.filter((item) => item !== null);
}

/** Admin: back for everyone, and reports can no longer hide it. */
export async function restore(kindOf: unknown, idOf: unknown): Promise<void> {
  const { kind, id } = target(kindOf, idOf);
  const { fights, throne } = await gameDb();
  const { matchedCount } =
    kind === "today"
      ? await throne.updateOne({ _id: id }, { $set: { cleared: true }, $unset: { flagged: "" } })
      : await fights.updateOne({ _id: id, deleted: { $ne: true } }, { $set: { cleared: true }, $unset: { hidden: "" } });
  if (!matchedCount) throw new GameError(404, "No such item.");
  forgetRace();
}

/**
 * Admin: gone for good. An argument leaves an empty, hidden record that counts for
 * nothing. A law in force is replaced by a palace law; the votes stay, but the ruler is
 * no longer at stake for it.
 */
export async function remove(kindOf: unknown, idOf: unknown): Promise<void> {
  const { kind, id } = target(kindOf, idOf);
  const { fights, reactions, reports, throne } = await gameDb();
  const { matchedCount } =
    kind === "today"
      ? await throne.updateOne({ _id: id, lawBy: { $ne: null } }, { $set: { law: palaceLaw(id), lawBy: null, lawUid: null }, $unset: { flagged: "" } })
      : await fights.updateOne(
          { _id: id, deleted: { $ne: true } },
          { $set: { hidden: true, deleted: true, lines: [], status: "over", touched: now() }, $unset: { winner: "", winnerUid: "", loserUid: "" } },
        );
  if (!matchedCount) throw new GameError(404, "No such item.");
  await Promise.all([reports.deleteMany({ kind, item: id }), reactions.deleteMany({ fightId: id })]);
  forgetRace();
}

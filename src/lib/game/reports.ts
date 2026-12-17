// Reports by citizens, and what an admin can do about them.

import { limit } from "./cast";
import { gameDb, isDuplicate, type ReportKind } from "./db";
import { GameError } from "./errors";
import { palaceLaw } from "./laws";
import { today } from "./throne";
import { now } from "./time";

const HIDE_AT = 3; // different citizens, each on a different network

/** The law in force may have come from the stack; then both are the same thing. */
async function target(kind: unknown, id: unknown): Promise<{ kind: ReportKind; id: string }> {
  if ((kind !== "law" && kind !== "reply" && kind !== "today") || typeof id !== "string") throw new GameError(400, "Report what?");
  const d = await today();
  return kind === "law" && id === d.lawId ? { kind: "today", id: d._id } : { kind, id };
}

/** Whoever wrote it, if it is something that can be reported. */
async function author({ kind, id }: { kind: ReportKind; id: string }): Promise<string | null> {
  const { rivals, replies, throne } = await gameDb();
  if (kind === "reply") return (await replies.findOne({ _id: id, hidden: { $ne: true } }))?.uid ?? null;
  if (kind === "law") return (await rivals.findOne({ _id: id, hidden: { $ne: true }, day: { $type: "string" } }))?.uid ?? null;
  const d = await throne.findOne({ _id: id, lawBy: { $ne: null } }); // palace laws cannot be reported
  return d && (d.lawUid ?? "unknown");
}

export async function report(uid: string, ip: string, kindOf: unknown, idOf: unknown): Promise<void> {
  const it = await target(kindOf, idOf);
  const by = await author(it);
  if (!by) throw new GameError(404, "That is gone already.");
  if (by === uid) throw new GameError(403, "You wrote that.");
  await limit(`report:${ip}`, 30);
  const { reports, rivals, replies, throne } = await gameDb();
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
  else if (it.kind === "law") await rivals.updateOne(open, { $set: { hidden: true } });
  else await replies.updateOne(open, { $set: { hidden: true } });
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
  const { reports, rivals, replies, throne } = await gameDb();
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
      const doc = kind === "law" ? await rivals.findOne({ _id: id }) : await replies.findOne({ _id: id });
      return doc && { ...common, text: doc.text, status: doc.hidden ? "hidden" : "visible", cleared: !!doc.cleared };
    }),
  );
  return items.filter((item) => item !== null);
}

/** Admin: back for everyone, and reports can no longer hide it. */
export async function restore(kindOf: unknown, idOf: unknown): Promise<void> {
  const { kind, id } = await target(kindOf, idOf);
  const { rivals, replies, throne } = await gameDb();
  const back = { $set: { cleared: true }, $unset: { hidden: "" as const } };
  const { matchedCount } =
    kind === "today"
      ? await throne.updateOne({ _id: id }, { $set: { cleared: true }, $unset: { flagged: "" } })
      : kind === "law"
        ? await rivals.updateOne({ _id: id, deleted: { $ne: true } }, back)
        : await replies.updateOne({ _id: id }, back);
  if (!matchedCount) throw new GameError(404, "No such item.");
}

/**
 * Admin: gone for good. A rival law leaves an empty, hidden record, so its writer
 * cannot simply post again the same day. A law in force is replaced by a palace law;
 * the votes stay, but the ruler is no longer at stake for it.
 */
export async function remove(kindOf: unknown, idOf: unknown): Promise<void> {
  const { rivals, replies, reactions, reports, throne } = await gameDb();
  const it = await target(kindOf, idOf);
  let found = 0;
  const lawId = it.kind === "today" ? (await throne.findOne({ _id: it.id }))?.lawId : it.kind === "law" ? it.id : null;
  if (it.kind === "reply") found = (await replies.deleteOne({ _id: it.id })).deletedCount;
  if (it.kind === "today") {
    const update = { $set: { law: palaceLaw(it.id), lawBy: null, lawUid: null }, $unset: { lawId: "", flagged: "" } } as const;
    found = (await throne.updateOne({ _id: it.id, lawBy: { $ne: null } }, update)).matchedCount;
  }
  if (lawId) {
    const gone = { $set: { hidden: true, deleted: true, text: "", key: `deleted:${lawId}` } };
    found += (await rivals.updateOne({ _id: lawId, day: { $type: "string" } }, gone)).matchedCount;
    await Promise.all([replies.deleteMany({ lawId }), reactions.deleteMany({ lawId })]);
  }
  if (!found) throw new GameError(404, "No such item.");
  await reports.deleteMany({ $or: [{ kind: it.kind, item: it.id }, { kind: "law", item: lawId ?? "" }] });
}

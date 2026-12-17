// What just happened to a citizen's comebacks and arguments. Nothing is stored for this:
// it is read by index from what is there, so it is cheap to ask every few seconds.

import { isFresh, isJudged } from "./comebacks";
import { gameDb, type PickDoc } from "./db";
import { liveFor, seatOf } from "./fights";
import { judgeable } from "./judging";
import { here } from "./players";
import { persons } from "./standings";
import { DAY_MS, now } from "./time";
import type { News, NewsItem } from "./types";

// Two requests can store things out of order, so each call looks back a little
// further than asked. The screen drops what it has already shown.
const OVERLAP_MS = 3000;

export async function news(uid: string | null, sinceInput: unknown, withInput: unknown = null): Promise<News> {
  const t = now();
  const asked = Number(sinceInput) || t;
  const since = Math.max(Math.min(asked, t) - OVERLAP_MS, t - 2 * DAY_MS);
  if (!uid) return { now: t, items: [], fresh: false, live: null, judging: await isJudged(null) };

  await here(uid);
  const live = await liveFor(uid, withInput); // also ends what went quiet
  const { comebacks, fights, picks, reactions } = await gameDb();
  const after = { $gt: since };
  const [own, argued, comeback, argument, judging] = await Promise.all([
    comebacks.find({ uid, at: { $gt: t - 2 * DAY_MS }, hidden: { $ne: true } }).toArray(),
    fights.find({ $or: [{ a: uid }, { b: uid }], touched: { $gt: t - 2 * DAY_MS }, status: "over", hidden: { $ne: true } }).sort({ touched: -1 }).limit(20).toArray(),
    isFresh(uid, since),
    fights.findOne({ ...judgeable, endedAt: { $gt: since }, a: { $ne: uid }, b: { $ne: uid } }),
    isJudged(uid),
  ]);
  const ids = own.map((c) => c._id);
  const [won, lost, reacted] = await Promise.all([
    ids.length ? picks.find({ winner: { $in: ids }, at: after }).sort({ at: 1 }).limit(100).toArray() : [],
    ids.length ? picks.find({ loser: { $in: ids }, at: after }).sort({ at: 1 }).limit(100).toArray() : [],
    ids.length + argued.length
      ? reactions.find({ item: { $in: [...ids, ...argued.map((f) => f._id)] }, at: after }).sort({ at: 1 }).limit(100).toArray()
      : [],
  ]);
  const met = [...won.map((p) => p.loser), ...lost.map((p) => p.winner)];
  const rivals = met.length ? await comebacks.find({ _id: { $in: met }, hidden: { $ne: true } }).toArray() : [];
  const writer = new Map(rivals.map((c) => [c._id, c]));
  const who = await persons([...rivals.map((c) => c.uid), ...argued.flatMap((f) => [f.a, f.b]), ...reacted.map((r) => r.uid)]);

  const items: (NewsItem & { at: number })[] = [];
  const verdict = (kind: "win" | "loss", about: string, rival: string, { duel, at }: PickDoc, n: number) => {
    const by = writer.get(rival);
    if (by) items.push({ at, id: `${kind}:${about}:${rival}:${at}:${n}`, kind, about, who: by.uid ? who(by.uid) : null, duel, text: by.text });
  };
  // The place among verdicts of the same millisecond keeps their ids apart.
  const nth = (all: typeof won, i: number) => all.slice(0, i).filter((p) => p.at === all[i].at && p.duel === all[i].duel).length;
  won.forEach((p, i) => verdict("win", p.winner, p.loser, p, nth(won, i)));
  lost.forEach((p, i) => verdict("loss", p.loser, p.winner, p, nth(lost, i)));
  for (const r of reacted) items.push({ at: r.at, id: `${r.item}:${r.at}:${r.emoji}:${who(r.uid).name}`, kind: "reaction", about: r.item, who: who(r.uid), emoji: r.emoji });
  for (const f of argued) {
    const mine = seatOf(f, uid)!;
    const common = { about: f._id, who: who(mine === "a" ? f.b : f.a) };
    if (f.endedAt! > since && f.lines.length > 1 && (f.end === "full" || f.end === "silence")) items.push({ at: f.endedAt!, id: `${f._id}:judging`, kind: "judging", ...common });
    if (f.winner && f.end !== "conceded" && f.wonAt! > since) {
      const result = { won: f.winner === mine, judged: f.judged, votes: f.winner === "a" ? f.forA : f.judged - f.forA };
      items.push({ at: f.wonAt!, id: `${f._id}:result:${f.wonAt}`, kind: "result", result, ...common });
    }
  }
  return { now: t, items: items.sort((x, y) => x.at - y.at).map(({ at: _, ...item }) => item), fresh: comeback || !!argument, live, judging };
}

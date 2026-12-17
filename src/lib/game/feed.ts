// What just happened in a citizen's arguments. Nothing is stored for this: it is read
// from the arguments themselves, by index, so it is cheap to ask every few seconds.

import { gameDb } from "./db";
import { endSilent, seatOf } from "./fights";
import { freshFights } from "./judging";
import { here } from "./players";
import { persons } from "./standings";
import { DAY_MS, now } from "./time";
import type { News, NewsItem, Person } from "./types";

// Two requests can store things out of order, so each call looks back a little
// further than asked. The screen drops what it has already shown.
const OVERLAP_MS = 3000;

export async function news(uid: string | null, sinceInput: unknown): Promise<News> {
  const t = now();
  const asked = Number(sinceInput) || t;
  const since = Math.max(Math.min(asked, t) - OVERLAP_MS, t - 2 * DAY_MS);
  if (!uid) return { now: t, items: [], fresh: [] };

  await Promise.all([endSilent(), here(uid)]);
  const { fights, reactions } = await gameDb();
  const [own, fresh, recent] = await Promise.all([
    fights.find({ $or: [{ a: uid }, { b: uid }], touched: { $gt: since }, hidden: { $ne: true } }).limit(50).toArray(),
    freshFights(uid, since),
    fights.find({ $or: [{ a: uid }, { b: uid }], touched: { $gt: t - 2 * DAY_MS }, status: "over", hidden: { $ne: true } }).sort({ touched: -1 }).limit(30).project<{ _id: string }>({ _id: 1 }).toArray(),
  ]);
  const reacted = recent.length
    ? await reactions.find({ fightId: { $in: recent.map((f) => f._id) }, at: { $gt: since } }).sort({ at: 1 }).limit(200).toArray()
    : [];
  if (!own.length && !reacted.length) return { now: t, items: [], fresh };

  const who = await persons([uid, ...own.flatMap((f) => [f.a, f.b]), ...reacted.map((r) => r.uid)]);
  const person = (id: string): Person => {
    const { seen: _, ...shown } = who(id);
    return shown;
  };
  const items: (NewsItem & { at: number })[] = reacted.map((r) => ({
    at: r.at, id: `${r.fightId}:${r.at}:${r.emoji}:${person(r.uid).name}`, kind: "reaction", fight: r.fightId, who: person(r.uid), emoji: r.emoji,
  }));
  for (const f of own) {
    const me = seatOf(f, uid)!;
    const them = me === "a" ? f.b : f.a;
    if (!them) continue;
    const add = (kind: NewsItem["kind"], at: number, more: Partial<NewsItem> = {}) =>
      items.push({ at, id: `${f._id}:${kind}:${at}`, kind, fight: f._id, who: person(them), ...more });
    // Only their latest line, and not the opening one that the viewer answered.
    const line = f.lines.findLast((l, i) => l.by !== me && i > 0);
    if (line && line.at > since && f.status !== "waiting") add("answer", line.at, { text: line.text });
    if (f.endedAt && f.endedAt > since) {
      if (f.end === "full" || f.end === "silence") add("judging", f.endedAt);
      else if (f.endedBy !== me) add(f.end === "conceded" ? "conceded" : "left", f.endedAt, f.end === "conceded" ? { title: who(uid).title } : {});
    }
    if (f.winner && f.end !== "conceded" && f.wonAt! > since) {
      const won = f.winner === me;
      add("result", f.wonAt!, {
        result: { won, judged: f.judged, votes: f.winner === "a" ? f.forA : f.judged - f.forA },
        ...(won ? { title: who(uid).title } : {}),
      });
    }
  }
  return { now: t, items: items.sort((x, y) => x.at - y.at).map(({ at: _, ...item }) => item), fresh };
}

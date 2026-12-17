// What happened on the throne, in words. All of it comes from the g_throne documents.

import { gameDb, type ThroneDoc } from "./db";
import { funniest, percent } from "./score";
import type { Rank } from "./types";

/** How yesterday ended, for someone with this rank then; or null. */
export function yesterday(d: ThroneDoc, uid: string | null, rank: Rank | null): string | null {
  const { last } = d;
  if (!last) return null;
  const votes = last.obey + last.rebel;
  const you = !!uid && last.rulerUid === uid;
  const stays = you ? "You stay" : `${last.ruler} stays`;

  let what = "";
  if (last.end === "revolt") what = you ? "You have fallen." : `${last.ruler} has fallen.`;
  else if (last.end === "asleep") what = `${you ? "You" : last.ruler} fell asleep: no new law, no throne.`;
  else if (last.end === "held") what = `${stays} on the throne.`;
  else if (last.end === "few") what = `Too few votes to count, so ${you ? "you stay" : stays}.`;
  else if (last.end === "safe") what = `It was not ${you ? "your" : "their"} law, so ${you ? "you stay" : stays}.`;

  let next = "";
  if (last.end === "revolt" || last.end === "asleep" || last.end === "drawn") {
    if (!last.nextUid) next = "The throne is empty.";
    else if (last.nextUid !== d.rulerUid) next = `${last.next} took the throne.`; // an admin crowned someone since
    else if (last.nextUid === uid) next = last.funniest ? "You wrote the funniest comeback, so you rule now." : "You were drawn from the voters, so you rule now.";
    else next = last.funniest ? `${last.next} wrote the funniest comeback and rules now.` : `${last.next} rules now.`;
  }
  const mine = rank && last.nextUid !== uid ? `You were the ${funniest(rank)}.` : "";
  return [votes ? `${percent(last).rebel}% rebelled.` : "Nobody voted.", what, next, mine].filter(Boolean).join(" ");
}

/** The last three changes of ruler, latest first. */
export async function history(): Promise<string[]> {
  const { throne } = await gameDb();
  const docs = await throne
    .find({ $or: [{ "last.end": { $in: ["revolt", "asleep", "drawn"] } }, { crowned: true }] })
    .sort({ _id: -1 })
    .limit(3)
    .toArray();
  return docs
    .flatMap((d) => {
      const lines: string[] = [];
      const { last } = d;
      if (d.crowned) lines.push(`${d.rulerName} was crowned by the palace.`);
      const heir = last?.nextUid
        ? last.funniest
          ? `${last.next} wrote the funniest comeback and took over.`
          : `${last.next} was drawn from the voters.` : "Nobody had voted, so the throne was empty.";
      if (last?.end === "revolt") lines.push(`Rebels threw out ${last.ruler} with ${percent(last).rebel}%. ${heir}`);
      if (last?.end === "asleep") lines.push(`${last.ruler} fell asleep and wrote no law. ${heir}`);
      if (last?.end === "drawn") lines.push(`The throne was empty. ${heir}`);
      return lines;
    })
    .slice(0, 3);
}

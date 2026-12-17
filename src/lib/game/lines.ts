// The laws of a day, and what each side says about them: the line the other side has to beat.

import { createHash } from "node:crypto";
import type { ThroneDoc } from "./db";
import { GameError } from "./errors";
import { ANY_OBEY, ANY_REBEL, MAIN_LAWS, SIDE_LAWS, TO_ANYTHING } from "./palace";
import { DAY_MS, startOf } from "./time";
import type { Side } from "./types";

const PER_DAY = 5;
export const MAIN = "law"; // the day's own law goes by this name

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const number = (text: string) => parseInt(hash(text).slice(0, 8), 16);

export interface DayLaw { id: string; law: string }

/** Today's law, then five side laws; the next five tomorrow, and round again. */
export function lawsOf(d: ThroneDoc): DayLaw[] {
  const start = ((startOf(d._id) / DAY_MS) % Math.ceil(SIDE_LAWS.length / PER_DAY)) * PER_DAY;
  const side = SIDE_LAWS.slice(start, start + PER_DAY).map(([law]) => ({ id: hash(`side:${law}`).slice(0, 12), law }));
  return [{ id: MAIN, law: d.law }, ...side];
}

export function findLaw(d: ThroneDoc, id: unknown): DayLaw {
  const law = lawsOf(d).find((x) => x.id === id);
  if (!law) throw new GameError(404, "That is not a law today.");
  return law;
}

const known = new Map([...MAIN_LAWS, ...SIDE_LAWS].map((e) => [e[0], e]));

/**
 * What this side says about the law, the same for everyone that day, with the jester's
 * comebacks to it. A ruler may have written the defence of their own law.
 */
export function lineOf(d: ThroneDoc, { id, law }: DayLaw, side: Side): { text: string; uid: string | null; jester: string[] } {
  if (id === MAIN && side === "obey" && d.defence && d.lawUid) {
    const from = number(d.defence) % TO_ANYTHING.length;
    return { text: d.defence, uid: d.lawUid, jester: [0, 1, 2].map((i) => TO_ANYTHING[(from + i) % TO_ANYTHING.length]) };
  }
  const entry = known.get(law);
  if (entry) return side === "obey" ? { text: entry[1], uid: null, jester: entry[2] } : { text: entry[3], uid: null, jester: entry[4] };
  const any = side === "obey" ? ANY_OBEY : ANY_REBEL;
  const [text, jester] = any[number(law) % any.length];
  return { text, uid: null, jester };
}

export const other = (side: Side): Side => (side === "obey" ? "rebel" : "obey");
export function checkSide(side: unknown): Side {
  if (side !== "obey" && side !== "rebel") throw new GameError(400, "Obey or rebel?");
  return side;
}
/** A fixed id for something that must exist only once. */
export const idOf = (text: string) => hash(text).slice(0, 24);

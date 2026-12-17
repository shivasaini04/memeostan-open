// The arithmetic of obey against rebel, used on the server and on the screen.

import type { Side } from "./types";

/** Whole percentages that never hide who is ahead, or that a side got any votes. */
export function percent({ obey, rebel }: { obey: number; rebel: number }): { obey: number; rebel: number } {
  if (!obey && !rebel) return { obey: 0, rebel: 0 };
  let r = Math.round((100 * rebel) / (obey + rebel));
  if (rebel > obey) r = Math.max(r, 51);
  if (rebel < obey) r = Math.min(r, 49);
  if (rebel) r = Math.max(r, 1);
  if (obey) r = Math.min(r, 99);
  return { obey: 100 - r, rebel: r };
}

export const strangers = (n: number) => `${n} ${n === 1 ? "stranger" : "strangers"}`;

type Judged = { judged: number; obey: number };

/** The share of judgments that would obey, in percent. */
export const liked = ({ judged, obey }: Judged) => percent({ obey, rebel: judged - obey }).obey;

// With few judgments a percentage says nothing, so those are told in numbers.
const PERCENT_FROM = 10;

/** "2 obey, 1 rebel", or "64% would obey". */
export const tally = (law: Judged) =>
  law.judged < PERCENT_FROM ? `${law.obey} obey, ${law.judged - law.obey} rebel` : `${liked(law)}% would obey`;

/** What others made of a law, for someone who just judged it. `law` includes their own judgment. */
export function verdict(law: Judged & { palace: boolean }, side: Side): string {
  const obeys = side === "obey";
  const others = law.judged - 1;
  const same = (obeys ? law.obey : law.judged - law.obey) - 1;
  if (others < 1) return law.palace ? "First verdict on this law." : "First verdict on this law. Its writer will see it.";
  const even = law.obey * 2 === law.judged;

  if (law.judged < PERCENT_FROM) {
    if (same === 0) return obeys ? "You’re the only one who would obey so far." : "You’re the only rebel so far.";
    if (even) return `Split right down the middle: ${law.obey} obey, ${law.obey} rebel.`;
    if (same === others) {
      const all = others === 1 ? "You and the one other judge" : `You and all ${others} others`;
      return `${all} ${obeys ? "would obey" : "rebelled"}.`;
    }
    return `You and ${same} of ${others} others ${obeys ? "would obey" : "rebelled"}.`;
  }

  const yours = obeys ? liked(law) : 100 - liked(law);
  if (even) return "Split right down the middle.";
  if (same === others) return obeys ? "Everyone obeys this one." : "Everyone rebels against this one.";
  if (yours < 50) return `You’re in the ${yours}% who ${obeys ? "would obey" : "rebel"}.`;
  if (yours <= 55) return `Nearly even: ${yours}% ${obeys ? "would obey" : "rebel"}, like you.`;
  return `${yours}% ${obeys ? "would obey" : "rebel"}, like you.`;
}

/**
 * How well liked a law surely is: the lower end of the 95% Wilson interval for the
 * share who would obey. 40 of 45 (0.77) beats 3 of 3 (0.44).
 */
export function liking(obey: number, judged: number): number {
  if (!judged) return 0;
  const z2 = 1.96 ** 2;
  const p = obey / judged;
  const spread = 1.96 * Math.sqrt((p * (1 - p) + z2 / (4 * judged)) / judged);
  return (p + z2 / (2 * judged) - spread) / (1 + z2 / judged);
}

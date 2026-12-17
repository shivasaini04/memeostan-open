// The arithmetic of obey against rebel, used on the server and on the screen.

import type { Seat } from "./types";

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

// With few judges a percentage says nothing, so those are told in numbers.
const PERCENT_FROM = 10;

/** What the other judges made of an argument, for someone who just judged it. `judged` includes them. */
export function ruling({ judged, forA }: { judged: number; forA: number }, pick: Seat, names: Record<Seat, string>): string {
  const name = names[pick];
  const votes = pick === "a" ? forA : judged - forA;
  const others = judged - 1;
  const same = votes - 1;
  if (others < 1) return "You’re the first judge. Three can decide it.";
  if (same === 0) return judged < PERCENT_FROM ? `You’re the only one for ${name} so far.` : `You’re the only one for ${name}.`;
  if (votes * 2 === judged) return judged < PERCENT_FROM ? `Dead even: ${votes} against ${votes}.` : "Split right down the middle.";
  if (judged < PERCENT_FROM) {
    if (same === others) return others === 1 ? `You and the one other judge pick ${name}.` : `You and all ${others} others pick ${name}.`;
    return `You and ${same} of ${others} others pick ${name}.`;
  }
  const { obey: a } = percent({ obey: forA, rebel: judged - forA });
  const yours = pick === "a" ? a : 100 - a;
  if (same === others) return `Everyone picks ${name}.`;
  return yours < 50 ? `You’re in the ${yours}% for ${name}.` : `${yours}% pick ${name}, like you.`;
}

// The arithmetic of obey against rebel, used on the server and on the screen.

import type { Seat, Side } from "./types";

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

/** 1st, 2nd, 3rd, 4th, 11th … */
export function ordinal(n: number): string {
  const tens = n % 100;
  const end = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}
export const funniest = ({ place, side }: { place: number; side: Side }) =>
  `${place > 1 ? `${ordinal(place)} ` : ""}funniest ${side === "rebel" ? "rebel" : "loyalist"}`;

const JESTER_WEIGHT = 0.5;
type Verdicts = { won: number; lost: number; jesterWon: number; jesterLost: number };

export const pointsOf = (c: Verdicts) => c.won + JESTER_WEIGHT * c.jesterWon;

/**
 * How funny a comeback surely is: the lower end of the 95% Wilson interval of its wins.
 * So 9 of 10 beats 3 of 3, and 45 of 50 beats 9 of 10.
 */
export function funny(c: Verdicts): number {
  const wins = pointsOf(c);
  const n = wins + c.lost + JESTER_WEIGHT * c.jesterLost;
  if (!n) return 0;
  const z = 1.96;
  const share = wins / n;
  const low = share + (z * z) / (2 * n) - z * Math.sqrt((share * (1 - share) + (z * z) / (4 * n)) / n);
  return wins ? low / (1 + (z * z) / n) : 0;
}

/** How the judges see the viewer's own comeback against another one. */
export function ownRuling({ judged, forA }: { judged: number; forA: number }, mine: Seat, other: string): string {
  const votes = mine === "a" ? forA : judged - forA;
  if (!judged) return "Nobody has judged these two yet.";
  if (judged === 1) return votes ? "The only judge so far picked yours." : `The only judge so far picked ${other}. One judge is no judge.`;
  if (votes === judged) return `All ${judged} judges picked yours.`;
  if (votes * 2 === judged) return `Dead even: ${votes} against ${votes}.`;
  return votes * 2 > judged ? `${votes} of ${judged} judges picked yours.` : `${judged - votes} of ${judged} judges picked ${other}. Judges have been wrong before.`;
}

const OUCH = ["Ouch.", "Demand a recount.", "Blame the weather.", "Yours was ahead of its time.", "A great day for humility.", "Your goat still believes in you."];
/** Comfort after a lost duel, always the same one for the same duel. */
export const ouch = (duel: string) => OUCH[parseInt(duel.slice(-6), 16) % OUCH.length];

// With few judges a percentage says nothing, so those are told in numbers.
const PERCENT_FROM = 10;

/** What the other judges made of two comebacks or an argument, for someone who just judged it. `judged` includes them. */
export function ruling({ judged, forA }: { judged: number; forA: number }, pick: Seat, names: Record<Seat, string>): string {
  const name = names[pick];
  const votes = pick === "a" ? forA : judged - forA;
  const others = judged - 1;
  const same = votes - 1;
  if (others < 1) return "You’re the first to judge these two.";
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

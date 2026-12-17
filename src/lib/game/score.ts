// The arithmetic of obey against rebel, used on the server and on the screen.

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

type Judged = { judged: number; obey: number };

/** The share of judgments that would obey, in percent. */
export const liked = ({ judged, obey }: Judged) => percent({ obey, rebel: judged - obey }).obey;

/** What people made of a law, for someone who just judged it. With few judgments a percentage says nothing. */
export const verdict = (law: Judged) =>
  law.judged < 5 ? "You’re one of the first to judge this." : `${liked(law)}% would obey`;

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

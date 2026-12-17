// Home preview: today's law, a line about it, and two comebacks of the palace jester.

import { findLaw, lineOf, MAIN } from "@/lib/game/lines";
import { today } from "@/lib/game/throne";
import { DAY_MS, now, startOf } from "@/lib/game/time";
import { duelImage } from "./LawImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "A line and two comebacks to it. Which comeback is funnier?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  try {
    const d = await today();
    const law = findLaw(d, MAIN);
    const { text, jester } = lineOf(d, law, "obey");
    // Not cached past midnight, when the law changes.
    const maxAge = Math.max(0, Math.min(300, Math.floor((startOf(d._id) + DAY_MS - now()) / 1000)));
    return duelImage({ law: law.law, side: "rebel", line: { text }, a: { text: jester[0] }, b: { text: jester[1] } }, maxAge);
  } catch (err) {
    console.error("home preview: could not read the day:", err);
    return duelImage({ law: "Socks with sandals are a crime.", side: "rebel", line: { text: "My eyes have rights too." }, a: { text: "Then close them. My toes are busy." }, b: { text: "So do my ankles. They voted." } }, 60);
  }
}

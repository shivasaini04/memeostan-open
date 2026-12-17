// Home preview: today's law.

import { getState } from "@/lib/game/store";
import { lawImage } from "./LawImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Memeostan: today's law. Obey or rebel?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  try {
    const { law, nextLawAt, now } = await getState(null);
    // Not cached past midnight, when the law changes.
    return lawImage("TODAY’S LAW IN MEMEOSTAN", law.text, Math.max(0, Math.min(300, Math.floor((nextLawAt - now) / 1000))));
  } catch (err) {
    console.error("home preview: could not read state:", err);
    return lawImage("MEMEOSTAN", "One law a day for a country where nobody knows you.", 60);
  }
}

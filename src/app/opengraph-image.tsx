// Home preview: today's law and the question. Never how the vote is going. 1200×630.

import { ImageResponse } from "next/og";
import { getState } from "@/lib/game/store";
import { INK, OBEY, PAPER, REBEL, SITE_HOST, clamp } from "./m/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Memeostan: today's law of the internet. Obey or rebel?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BUTTON = { display: "flex", flex: 1, alignItems: "center", justifyContent: "center", padding: "18px 0", borderRadius: 20 } as const;

export default async function Image() {
  let law = "A random person rules the internet and makes one law a day.";
  let maxAge = 60;

  try {
    const state = await getState(null);
    law = state.law.text;
    // Not past midnight, when the law changes.
    maxAge = Math.max(0, Math.min(300, Math.floor((state.nextLawAt - state.now) / 1000)));
  } catch (err) {
    console.error("home preview: could not read state:", err);
  }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK }}>
        <div style={{ display: "flex", justifyContent: "space-between", background: INK, color: PAPER, padding: "22px 56px", fontSize: 34 }}>
          <div style={{ display: "flex" }}>TODAY’S LAW OF THE INTERNET</div>
          <div style={{ display: "flex", opacity: 0.75 }}>{SITE_HOST}</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", padding: "0 56px", fontSize: law.length > 70 ? 60 : 84, lineHeight: 1.15 }}>
          {clamp(law, 130)}
        </div>
        <div style={{ display: "flex", gap: 32, padding: "0 56px 48px", fontSize: 72, color: PAPER }}>
          <div style={{ ...BUTTON, background: OBEY }}>OBEY</div>
          <div style={{ display: "flex", alignItems: "center", fontSize: 44, color: INK }}>or</div>
          <div style={{ ...BUTTON, background: REBEL }}>REBEL?</div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` } }
  );
}

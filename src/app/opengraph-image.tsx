// Home preview: today's decree and who rules. 1200×630.

import { ImageResponse } from "next/og";
import { getState } from "@/lib/game/store";
import { INK, PAPER, SITE_HOST, clamp } from "./m/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Memeostan: today's decree and ruler";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  let law = "The best meme takes the throne. The ruler makes the decrees.";
  let ruler = "A meme country";

  try {
    const state = await getState(null);
    law = state.law.text;
    ruler = state.reign ? `Ruler: ${state.reign.rulerName}` : "The throne is empty";
  } catch (err) {
    console.error("home preview: could not read state:", err);
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: PAPER,
          color: INK,
        }}
      >
        <div style={{ display: "flex", background: INK, color: PAPER, padding: "24px 56px", fontSize: 38 }}>
          MEMEOSTAN
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            flex: 1,
            padding: "0 56px",
          }}
        >
          <div style={{ display: "flex", fontSize: 30, opacity: 0.65 }}>TODAY’S DECREE</div>
          <div style={{ display: "flex", marginTop: 18, fontSize: 68, lineHeight: 1.2 }}>{clamp(law, 130)}</div>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: `5px solid ${INK}`,
            padding: "24px 56px",
            fontSize: 32,
          }}
        >
          <div style={{ display: "flex" }}>{clamp(ruler, 44)}</div>
          <div style={{ display: "flex", opacity: 0.6 }}>{SITE_HOST}</div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } }
  );
}

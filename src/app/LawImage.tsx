// The preview image, 1200×630: a line, two comebacks and the question. Never who wrote them or who is ahead.

import { ImageResponse } from "next/og";
import type { DuelView } from "@/lib/game/types";
import { INK, OBEY, PAPER, REBEL, SITE_HOST, clamp } from "./share";

export const size = { width: 1200, height: 630 };

// The renderer draws code points in order, so the Devanagari "i" sign (written after
// its consonant, drawn before it) has to be moved in front by hand.
export const shapeHindi = (s: string) =>
  s.replace(/((?:[\u0915-\u0939\u0958-\u095f]\u093c?\u094d)*[\u0915-\u0939\u0958-\u095f]\u093c?)\u093f/g, "\u093f$1");

type Shown = Pick<DuelView, "law" | "side"> & Record<"line" | "a" | "b", { text: string }>;

export function duelImage({ law, line, side, a, b }: Shown, maxAge: number) {
  const said = (text: string) => (
    <div style={{ display: "flex", flex: 1, alignItems: "center", padding: "20px 30px", borderRadius: 26, background: side === "obey" ? OBEY : REBEL, color: PAPER, fontSize: text.length > 60 ? 36 : 46, lineHeight: 1.2, wordBreak: "break-word" }}>
      {shapeHindi(text)}
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 12, minHeight: 190, background: INK, color: PAPER, padding: "24px 48px" }}>
          <div style={{ display: "flex", fontSize: 28, opacity: 0.75 }}>{`The law: ${shapeHindi(clamp(law, 70))}`}</div>
          <div style={{ display: "flex", fontSize: line.text.length > 60 ? 44 : 56, lineHeight: 1.15 }}>{`“${shapeHindi(line.text)}”`}</div>
        </div>
        <div style={{ display: "flex", flex: 1, gap: 28, padding: "30px 48px 18px" }}>
          {said(a.text)}
          {said(b.text)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "0 48px 28px" }}>
          <div style={{ display: "flex", fontSize: 56 }}>Which comeback is funnier?</div>
          <div style={{ display: "flex", fontSize: 30, opacity: 0.7 }}>{SITE_HOST}</div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` } },
  );
}

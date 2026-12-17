// Preview images, 1200×630: a law or an argument, and the question. Never who is ahead.

import { ImageResponse } from "next/og";
import type { FightView } from "@/lib/game/types";
import { INK, OBEY, PAPER, REBEL, SITE_HOST, clamp } from "./share";

export const size = { width: 1200, height: 630 };

const BUTTON = { display: "flex", flex: 1, alignItems: "center", justifyContent: "center", padding: "18px 0", borderRadius: 20 } as const;

// The renderer draws code points in order, so the Devanagari "i" sign (written after
// its consonant, drawn before it) has to be moved in front by hand.
export const shapeHindi = (s: string) =>
  s.replace(/((?:[\u0915-\u0939\u0958-\u095f]\u093c?\u094d)*[\u0915-\u0939\u0958-\u095f]\u093c?)\u093f/g, "\u093f$1");

export function lawImage(heading: string, law: string, maxAge: number) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK }}>
        <div style={{ display: "flex", justifyContent: "space-between", background: INK, color: PAPER, padding: "22px 56px", fontSize: 34 }}>
          <div style={{ display: "flex" }}>{heading}</div>
          <div style={{ display: "flex", opacity: 0.75 }}>{SITE_HOST}</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", padding: "0 56px", fontSize: law.length > 70 ? 60 : 84, lineHeight: 1.15, wordBreak: "break-word" }}>
          {shapeHindi(clamp(law, 130))}
        </div>
        <div style={{ display: "flex", gap: 32, padding: "0 56px 48px", fontSize: 72, color: PAPER }}>
          <div style={{ ...BUTTON, background: OBEY }}>OBEY</div>
          <div style={{ display: "flex", alignItems: "center", fontSize: 44, color: INK }}>or</div>
          <div style={{ ...BUTTON, background: REBEL }}>REBEL?</div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` } },
  );
}

export function fightImage({ law, a, b, aSide, lines }: FightView, maxAge: number) {
  const bubble = (name: string, text: string, side: string, right: boolean) => (
    <div style={{ display: "flex", flexDirection: "column", alignSelf: right ? "flex-end" : "flex-start", width: 860 }}>
      <div style={{ display: "flex", fontSize: 28, opacity: 0.8 }}>{name}</div>
      <div style={{ display: "flex", padding: "16px 28px", borderRadius: 26, background: side === "obey" ? OBEY : REBEL, color: PAPER, fontSize: text.length > 80 ? 34 : 44, lineHeight: 1.2, wordBreak: "break-word" }}>
        {shapeHindi(text)}
      </div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK }}>
        <div style={{ display: "flex", background: INK, color: PAPER, padding: "20px 48px", fontSize: law.length > 60 ? 32 : 40 }}>{shapeHindi(clamp(law, 120))}</div>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", gap: 18, padding: "0 48px" }}>
          {bubble(a.name, lines[0].text, aSide, false)}
          {bubble(b!.name, lines[1].text, aSide === "obey" ? "rebel" : "obey", true)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "0 48px 30px" }}>
          <div style={{ display: "flex", fontSize: 68 }}>Who won?</div>
          <div style={{ display: "flex", fontSize: 30, opacity: 0.7 }}>{SITE_HOST}</div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": `public, max-age=${maxAge}, s-maxage=${maxAge}` } },
  );
}

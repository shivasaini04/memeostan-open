// Share preview for one meme: caption, verdict stamp, law, and the picture if
// there is one. 1200×630. next/og allows flexbox only and cannot decode webp.

import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { getMeme, getMemeImage, getState } from "@/lib/game/store";
import { COMPLIED, GUILTY, INK, PAPER, SITE_HOST, clamp } from "../share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "A meme judged in Memeostan";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const PICTURE = { width: 520, height: 630 };

/** The meme's picture as a data URI satori can draw, or null. */
async function picture(id: string): Promise<string | null> {
  try {
    const image = await getMemeImage(id);
    if (!image) return null;
    try {
      // sharp ships with Next; it turns webp into png and applies EXIF rotation.
      const { default: sharp } = await import("sharp");
      const png = await sharp(image.data)
        .rotate()
        .resize(PICTURE.width, PICTURE.height, { fit: "contain", background: INK })
        .png()
        .toBuffer();
      return `data:image/png;base64,${png.toString("base64")}`;
    } catch (err) {
      console.error("share card: could not convert picture:", err);
      if (image.type !== "image/jpeg" && image.type !== "image/png") return null;
      return `data:${image.type};base64,${image.data.toString("base64")}`;
    }
  } catch (err) {
    console.error("share card: could not read picture:", err);
    return null;
  }
}

// satori draws code points in order, so the Devanagari "i" sign (written after
// its consonant, drawn before it) has to be moved in front by hand.
const shapeHindi = (s: string) =>
  s.replace(/((?:[\u0915-\u0939\u0958-\u095f]\u093c?\u094d)*[\u0915-\u0939\u0958-\u095f]\u093c?)\u093f/g, "\u093f$1");

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meme = await getMeme(id);
  if (!meme) notFound();

  const { reign } = await getState(null);
  const src = meme.imageUrl ? await picture(id) : null;
  const colour = meme.verdict === "GUILTY" ? GUILTY : COMPLIED;
  const length = meme.caption.length;
  const captionSize = src ? (length > 90 ? 34 : 46) : length > 140 ? 38 : length > 70 ? 48 : 68;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: PAPER, color: INK }}>
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" width={PICTURE.width} height={PICTURE.height} style={{ objectFit: "contain" }} />
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
            padding: "40px 48px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26 }}>
            <div style={{ display: "flex" }}>MEMEOSTAN</div>
            <div style={{ display: "flex", opacity: 0.6 }}>{`${clamp(meme.author, 24)}${meme.official ? " (official)" : ""}`}</div>
          </div>

          <div
            style={{
              display: "flex",
              maxHeight: 260,
              overflow: "hidden",
              fontSize: captionSize,
              lineHeight: 1.25,
              wordBreak: "break-word",
            }}
          >
            “{shapeHindi(clamp(meme.caption, src ? 160 : 200))}”
          </div>

          <div style={{ display: "flex" }}>
            <div
              style={{
                display: "flex",
                padding: "6px 28px",
                border: `8px solid ${colour}`,
                borderRadius: 10,
                color: colour,
                fontSize: 68,
                letterSpacing: 4,
                transform: "rotate(-3deg)",
              }}
            >
              {meme.verdict}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 26, lineHeight: 1.3 }}>Law: {clamp(meme.law, 100)}</div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 16,
                paddingTop: 16,
                borderTop: `4px solid ${INK}`,
                fontSize: 26,
              }}
            >
              <div style={{ display: "flex" }}>{reign ? "Overthrow the ruler" : "Take the throne"}</div>
              <div style={{ display: "flex", opacity: 0.6 }}>{SITE_HOST}</div>
            </div>
          </div>
        </div>
      </div>
    ),
    // Short cache: an admin can delete a meme.
    { ...size, headers: { "Cache-Control": "public, max-age=600, s-maxage=600" } }
  );
}

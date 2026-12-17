import { DAY_MS, dayOf } from "@/lib/game/time";
import type { GameState, MemeView } from "@/lib/game/types";

export class ApiError extends Error {}

// Every endpoint answers JSON; failures carry { error }.
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("Cannot reach Memeostan. Check your internet and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    throw new ApiError(body?.error ?? `The government office broke (error ${res.status}). Try again.`);
  }
  return body as T;
}

export function postJson(url: string, data: unknown) {
  return api<{ state: GameState }>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
}

const MAX_BYTES = 290_000; // server limit is 300KB

// Re-encode in the browser so the upload always fits.
export async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ApiError("That picture could not be read. Try a JPG, PNG or screenshot.");
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ApiError("Your browser cannot resize pictures.");
  try {
    for (let side = 1200; side >= 300; side = Math.floor(side * 0.75)) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "#fff"; // JPEG has no transparency
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.55]) {
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", quality));
        if (blob && blob.size <= MAX_BYTES) return blob;
      }
    }
  } finally {
    bitmap.close();
  }
  throw new ApiError("That picture is too big even after shrinking. Try another one.");
}

/** "Law" only for today's; anything older says so. */
export function lawLabel(meme: MemeView, today: string, now: number): { label: string; old: boolean } {
  const day = dayOf(meme.createdAt);
  if (day === dayOf(now) && meme.law === today) return { label: "Law", old: false };
  return { label: day === dayOf(now - DAY_MS) ? "Yesterday’s law" : "Earlier law", old: true };
}

/** What a share says and opens. Never the split: that is for people who voted. */
export function shareOf(what: MemeView | GameState): { text: string; path: string; memeId?: string } {
  if ("caption" in what) {
    const did = what.side === "rebel" ? "rebelled" : "obeyed";
    return {
      text: `The law: “${what.law}” ${what.mine ? "I" : what.author} ${did}. Obey or rebel?`,
      path: `/m/${what.id}`,
      memeId: what.id,
    };
  }
  const { law, me } = what;
  const intro = me?.wroteLaw ? "I rule the internet today. My law" : "Today’s law of the internet";
  // The date keeps chat apps from showing an earlier day's saved preview.
  return { text: `${intro}: “${law.text}” Obey or rebel?`, path: `/?d=${law.day}` };
}

/** The phone's share sheet if there is one, else the link goes to the clipboard. */
export async function share(what: MemeView | GameState): Promise<{ copied: boolean; url: string } | null> {
  const { text, path, memeId } = shareOf(what);
  // Not awaited: the share sheet must open straight from the tap.
  void postJson("/api/game/share", { memeId }).catch(() => {});
  const url = window.location.origin + path;
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return null;
    } catch (e) {
      if ((e as Error).name === "AbortError") return null; // user closed the sheet
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return { copied: true, url };
  } catch {
    return { copied: false, url };
  }
}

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

function crime({ lawKind, lawValue }: MemeView): string {
  switch (lawKind) {
    case "ban_word": return `say “${lawValue}”`;
    case "require_word": return `post without saying “${lawValue}”`;
    case "max_words": return `use more than ${lawValue} ${lawValue === "1" ? "word" : "words"}`;
    case "no_letter": return `use the letter “${lawValue.toUpperCase()}”`;
  }
}

export function shareText(meme: MemeView): string {
  if (meme.verdict === "COMPLIED") return "I obeyed the law of Memeostan.";
  const today = new Date(meme.createdAt).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10) ? "Today it is" : "It was";
  return `${today} illegal to ${crime(meme)}. I was arrested.`;
}

export async function share(meme: MemeView) {
  // Not awaited: the share sheet must open straight from the tap.
  void postJson("/api/game/share", { memeId: meme.id }).catch(() => {});
  const text = shareText(meme);
  const url = `${window.location.origin}/m/${meme.id}`;
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // user closed the sheet
    }
  }
  const intent = `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
  window.open(intent, "_blank", "noopener,noreferrer");
}

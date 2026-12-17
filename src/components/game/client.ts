import type { FightView, GameState } from "@/lib/game/types";

export class ApiError extends Error {
  /** status 0: the request never got through, so trying again may help. */
  constructor(message: string, public status: number) {
    super(message);
  }
}

// Every endpoint answers JSON; failures carry { error }.
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("Cannot reach Memeostan. Check your internet and try again.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    throw new ApiError(body?.error ?? `The government office broke (error ${res.status}). Try again.`, res.status);
  }
  return body as T;
}

export const post = <T = { state: GameState }>(url: string, data: unknown) =>
  api<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
    keepalive: true, // a tap still counts if the page closes right after it
  });

/** What a share says and opens. Never who is ahead: that is for people who voted or judged. */
export const shareFight = ({ id, law, a, b }: FightView) => ({
  text: `${a.name} and ${b?.name} argue in Memeostan: “${law}” Who won?`,
  path: `/a/${id}`,
  id,
});
export const shareToday = ({ law, me }: GameState) => ({
  text: `${law.mine && me?.isRuler ? "I rule Memeostan today. My law" : "Today’s law in Memeostan"}: “${law.text}” Obey or rebel?`,
  // The date keeps chat apps from showing an earlier day's saved preview.
  path: `/?d=${law.day}`,
  id: undefined as string | undefined,
});

/** The phone's share sheet if there is one, else the link goes to the clipboard. */
export async function share({ text, path, id }: ReturnType<typeof shareToday>): Promise<{ copied: boolean; url: string } | null> {
  // Not awaited: the share sheet must open straight from the tap.
  void post("/api/game/share", { id }).catch(() => {});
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

/** A short tap in the hand, on phones that can. */
export function buzz(pattern: number | number[]) {
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(pattern);
}

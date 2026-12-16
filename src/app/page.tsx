import { cookies } from "next/headers";
import Game from "@/components/game/Game";
import { getState } from "@/lib/game/store";
import type { GameState } from "@/lib/game/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookie = (await cookies()).get("mm_uid")?.value;
  const uid = cookie && /^[a-f0-9]{32}$/.test(cookie) ? cookie : null;

  let initial: GameState | null = null;
  try {
    initial = await getState(uid);
  } catch (err) {
    console.error("home: could not read state:", err); // the client retries and shows the error
  }

  return <Game initial={initial} />;
}

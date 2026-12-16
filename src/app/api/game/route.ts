import { handle, hashIp, readUid } from "@/lib/game/http";
import { record } from "@/lib/game/stats";
import { getState } from "@/lib/game/store";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(async () => {
    // Counted here, not on the page render, so only browsers running the game count.
    await record("visit", hashIp(req));
    return getState(readUid(req));
  });

import { readJson, write } from "@/lib/game/http";
import { react } from "@/lib/game/rivals";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { lawId, emoji } = await readJson(req);
    await react(uid, ip, lawId, emoji);
    return { ok: true };
  });

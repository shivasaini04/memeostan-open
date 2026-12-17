import { readJson, write } from "@/lib/game/http";
import { react } from "@/lib/game/judging";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { id, emoji } = await readJson(req);
    await react(uid, ip, id, emoji);
    return { ok: true };
  });

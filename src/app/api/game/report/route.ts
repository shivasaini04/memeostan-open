import { readJson, write } from "@/lib/game/http";
import { report } from "@/lib/game/reports";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { kind, id } = await readJson(req);
    await report(uid, ip, kind, id);
    return { ok: true };
  });

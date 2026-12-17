import { createHash, timingSafeEqual } from "node:crypto";
import { crown, deleteMeme } from "@/lib/game/actions";
import { GameError } from "@/lib/game/errors";
import { readJson, write } from "@/lib/game/http";
import { listReported, remove, restore } from "@/lib/game/reports";
import { dailyStats } from "@/lib/game/stats";

const digest = (s: string) => createHash("sha256").update(s).digest();

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const key = process.env.ADMIN_KEY;
    if (!key) throw new GameError(404, "Not found.");
    if (!timingSafeEqual(digest(req.headers.get("x-admin-key") ?? ""), digest(key))) {
      throw new GameError(403, "Wrong key.");
    }
    const { op, kind, id, memeId } = await readJson(req);
    if (op === "crown") return crown(uid);
    if (op === "stats") return { days: await dailyStats() };
    if (op === "reported") return { items: await listReported() };
    if (op === "delete" && memeId !== undefined) return deleteMeme(memeId);
    if (op === "delete") await remove(kind, id);
    else if (op === "restore") await restore(kind, id);
    else throw new GameError(400, "Unknown op.");
    return { items: await listReported() };
  });

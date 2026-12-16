import { createHash, timingSafeEqual } from "node:crypto";
import { crown, deleteMeme, MAX_IMAGE_BYTES, seed } from "@/lib/game/actions";
import { GameError } from "@/lib/game/errors";
import { readForm, readJson, write } from "@/lib/game/http";
import { dailyStats } from "@/lib/game/stats";

const digest = (s: string) => createHash("sha256").update(s).digest();

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const key = process.env.ADMIN_KEY;
    if (!key) throw new GameError(404, "Not found.");
    if (!timingSafeEqual(digest(req.headers.get("x-admin-key") ?? ""), digest(key))) {
      throw new GameError(403, "Wrong key.");
    }
    if (req.headers.get("content-type")?.startsWith("multipart/")) {
      const form = await readForm(req, MAX_IMAGE_BYTES + 8 * 1024);
      const file = form.get("image");
      if (form.get("op") !== "seed") throw new GameError(400, "Unknown op.");
      const image = file && typeof file !== "string" ? Buffer.from(await file.arrayBuffer()) : null;
      return seed(form.get("name"), { caption: form.get("caption"), side: form.get("side"), image });
    }
    const { op, memeId } = await readJson(req);
    if (op === "crown") return crown(uid);
    if (op === "delete") return deleteMeme(uid, memeId);
    if (op === "stats") return { days: await dailyStats() };
    throw new GameError(400, "Unknown op.");
  });

import { judge } from "@/lib/game/judging";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { id, pick } = await readJson(req);
    return { fight: await judge(uid, ip, id, pick) };
  });

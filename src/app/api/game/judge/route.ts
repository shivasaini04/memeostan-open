import { readJson, write } from "@/lib/game/http";
import { judge } from "@/lib/game/rivals";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { lawId, side } = await readJson(req);
    return { law: await judge(uid, ip, lawId, side) };
  });

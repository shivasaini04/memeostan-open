import { match } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { topic, side } = await readJson(req);
    return { fight: await match(uid, topic, side) };
  });

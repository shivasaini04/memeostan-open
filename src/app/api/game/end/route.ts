import { end } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { id, how } = await readJson(req);
    return { fight: await end(uid, id, how) };
  });

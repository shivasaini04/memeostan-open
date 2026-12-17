import { live } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { id, typing } = await readJson(req);
    return { fight: await live(uid, id, typing === true) };
  });

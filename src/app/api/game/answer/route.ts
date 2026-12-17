import { answer } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { id, yes } = await readJson(req);
    return { fight: await answer(uid, id, yes === true) };
  });

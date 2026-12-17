import { say } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { id, text } = await readJson(req);
    return { fight: await say(uid, id, text) };
  });

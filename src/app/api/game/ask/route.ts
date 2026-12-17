import { ask } from "@/lib/game/fights";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { to } = await readJson(req);
    return { fight: await ask(uid, ip, to) };
  });

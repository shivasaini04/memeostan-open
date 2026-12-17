import { comeback } from "@/lib/game/actions";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { law, side, text } = await readJson(req);
    return comeback(uid, ip, law, side, text);
  });

import { decree } from "@/lib/game/actions";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => {
    const { kind, value } = await readJson(req);
    return decree(uid, kind, value);
  });

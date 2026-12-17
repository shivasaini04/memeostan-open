import { writeLaw } from "@/lib/game/actions";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid) => writeLaw(uid, (await readJson(req)).text));

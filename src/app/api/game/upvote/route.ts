import { upvote } from "@/lib/game/actions";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => upvote(uid, ip, (await readJson(req)).memeId));

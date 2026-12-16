import { recordShare } from "@/lib/game/actions";
import { readJson, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (_uid, ip) => recordShare(ip, (await readJson(req)).memeId));

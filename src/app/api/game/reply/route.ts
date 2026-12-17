import { handle, readJson, readUid, write } from "@/lib/game/http";
import { getReplies, reply } from "@/lib/game/replies";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(async () => ({ replies: await getReplies(new URL(req.url).searchParams.get("law"), readUid(req)) }));

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const { lawId, text } = await readJson(req);
    return { replies: await reply(uid, ip, lawId, text) };
  });

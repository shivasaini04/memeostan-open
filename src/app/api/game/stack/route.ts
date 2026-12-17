import { handle, readUid } from "@/lib/game/http";
import { nextFights } from "@/lib/game/judging";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(async () => {
    const skip = (new URL(req.url).searchParams.get("skip") ?? "").split(",").slice(0, 50);
    return { fights: await nextFights(readUid(req), skip) };
  });

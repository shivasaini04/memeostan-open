import { handle, readUid } from "@/lib/game/http";
import { nextLaws } from "@/lib/game/rivals";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(async () => {
    const skip = (new URL(req.url).searchParams.get("skip") ?? "").split(",").slice(0, 50);
    return { laws: await nextLaws(readUid(req), skip) };
  });

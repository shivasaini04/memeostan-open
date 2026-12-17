import { news } from "@/lib/game/feed";
import { handle, readUid } from "@/lib/game/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(() => {
    const { searchParams } = new URL(req.url);
    return news(readUid(req), searchParams.get("since"), searchParams.get("with"));
  });

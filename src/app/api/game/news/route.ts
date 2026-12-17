import { news } from "@/lib/game/feed";
import { handle, readUid } from "@/lib/game/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => handle(() => news(readUid(req), new URL(req.url).searchParams.get("since")));

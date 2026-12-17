import { topics } from "@/lib/game/fights";
import { handle, readUid } from "@/lib/game/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => handle(async () => ({ topics: await topics(readUid(req)) }));

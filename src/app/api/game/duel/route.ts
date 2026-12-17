import { getDuel } from "@/lib/game/comebacks";
import { GameError } from "@/lib/game/errors";
import { handle, readUid } from "@/lib/game/http";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(async () => {
    const card = await getDuel(new URL(req.url).searchParams.get("id"), readUid(req));
    if (!card) throw new GameError(404, "That comeback is gone.");
    return { card };
  });

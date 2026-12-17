import { handle, readJson, readUid, write } from "@/lib/game/http";
import { changeMe, recordOf } from "@/lib/game/players";
import { getState } from "@/lib/game/store";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => handle(() => recordOf(readUid(req)));

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    await changeMe(uid, ip, await readJson(req));
    return { state: await getState(uid) };
  });

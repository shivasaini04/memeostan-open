import { readJson, write } from "@/lib/game/http";
import { writeRival } from "@/lib/game/rivals";
import { getState } from "@/lib/game/store";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    await writeRival(uid, ip, (await readJson(req)).text);
    return { state: await getState(uid) };
  });

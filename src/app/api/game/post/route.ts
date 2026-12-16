import { createPost, MAX_IMAGE_BYTES } from "@/lib/game/actions";
import { GameError } from "@/lib/game/errors";
import { readForm, write } from "@/lib/game/http";

export const POST = (req: Request) =>
  write(req, async (uid, ip) => {
    const form = await readForm(req, MAX_IMAGE_BYTES + 8 * 1024);
    const file = form.get("image");
    if (typeof file === "string" && file) throw new GameError(400, "Picture must be a file.");
    const image = file && typeof file !== "string" && file.size ? Buffer.from(await file.arrayBuffer()) : null;
    return createPost(uid, ip, { caption: form.get("caption"), side: form.get("side"), image });
  });

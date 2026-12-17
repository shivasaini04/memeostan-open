import { handle } from "@/lib/game/http";
import { getMemeImage } from "@/lib/game/memes";

export const dynamic = "force-dynamic";

export const GET = (_req: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async () => {
    const image = await getMemeImage((await params).id);
    if (!image) return Response.json({ error: "No such picture." }, { status: 404 });
    return new Response(new Uint8Array(image.data), {
      headers: {
        "content-type": image.type,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        // Short, so an admin delete takes effect quickly.
        "cache-control": "public, max-age=300",
      },
    });
  });

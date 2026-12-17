// Memes from before the stack. Nobody can post new ones; their links still open.

import { gameDb } from "./db";
import type { Side } from "./types";

export interface MemeView {
  id: string;
  author: string;
  caption: string;
  imageUrl: string | null;
  side: Side;
  law: string; // the law it answered
  official: boolean; // from one of the game's own characters
}

const isMemeId = (id: string) => /^[a-f0-9]{24}$/.test(id);

export async function getMeme(id: string): Promise<MemeView | null> {
  if (!isMemeId(id)) return null;
  const m = await (await gameDb()).memes.findOne({ _id: id });
  return m && {
    id,
    author: m.author,
    caption: m.caption,
    imageUrl: m.hasImage ? `/api/meme/${id}/image` : null,
    side: m.verdict === "GUILTY" ? "rebel" : "obey",
    law: m.law,
    official: !!m.official,
  };
}

export async function getMemeImage(id: string): Promise<{ data: Buffer; type: string } | null> {
  if (!isMemeId(id)) return null;
  const image = await (await gameDb()).images.findOne({ _id: id });
  return image ? { data: Buffer.from(image.data.buffer), type: image.type } : null;
}

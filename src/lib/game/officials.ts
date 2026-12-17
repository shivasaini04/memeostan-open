// Every day three official memes appear, on the first read of the day. The lines
// are written in advance and have to work under any law a ruler invents. They are opinions, never votes.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Binary } from "mongodb";
import { gameDb, isDuplicate, type MemeDoc } from "./db";
import { DAY_MS, startOf, weekStart } from "./time";
import type { Side } from "./types";

const CHARACTERS = {
  goat: "Royal Goat",
  potato: "Ministry of Potatoes",
  naps: "Department of Naps",
  pigeon: "Tax Pigeon",
  police: "Meme Police",
};

type Line = [sticker: keyof typeof CHARACTERS, side: Side, caption: string];

/** One row per day, then round again. Each row has both sides. */
export const LINES: [Line, Line, Line][] = [
  [["goat", "rebel", "The Royal Goat has read the law. Then ate it."],
   ["potato", "obey", "The Ministry fully supports this law, having not read it."],
   ["naps", "rebel", "We will obey right after this nap. Do not wait up."]],
  [["pigeon", "obey", "A wonderful law. There is now a small fee for hearing it."],
   ["police", "rebel", "I was sent to enforce this. I have chosen lunch."],
   ["goat", "obey", "The Royal Goat approves. Applause may be paid in snacks."]],
  [["naps", "obey", "We obeyed in a dream. It went extremely well."],
   ["potato", "rebel", "The potatoes held a vote. They are staying underground."],
   ["pigeon", "rebel", "I do not follow laws. I follow people holding fries."]],
  [["police", "obey", "Everyone is obeying. I checked from this chair."],
   ["goat", "rebel", "My lawyer is also a goat. He ate the case."],
   ["potato", "obey", "Effective immediately, every potato is very excited."]],
  [["pigeon", "obey", "Loyalty noted. Loyalty taxed at thirty percent."],
   ["naps", "rebel", "Our official response: zzz."],
   ["police", "obey", "I support the law and whoever brings the snacks."]],
  [["goat", "obey", "Bold law. Crunchy, too. Ten out of ten."],
   ["police", "rebel", "I have investigated this law. It seems suspicious."],
   ["potato", "rebel", "The Ministry has filed this law under Mashed."]],
  [["naps", "obey", "Fully loyal. Fully horizontal."],
   ["pigeon", "rebel", "The ruler forgot to feed the pigeons. This means war."],
   ["goat", "obey", "I was going to rebel, but the palace has biscuits."]],
  [["potato", "obey", "A potato of few words says: fine."],
   ["police", "obey", "Great law. I wrote it down on a doughnut."],
   ["naps", "rebel", "This law was issued during nap hours. It does not count."]],
  [["pigeon", "obey", "I obey. Please keep the receipt."],
   ["goat", "rebel", "No. Signed, a goat standing on the throne."],
   ["potato", "rebel", "We have been peeled by worse laws than this."]],
  [["police", "rebel", "I tried to stop the rebels. Now I am their treasurer."],
   ["naps", "obey", "We would cheer louder, but someone is sleeping."],
   ["pigeon", "rebel", "Your law has been reviewed and pooped on."]],
  [["goat", "obey", "Long live the ruler, and long live the ruler's snack drawer."],
   ["potato", "rebel", "The potatoes demand a second opinion."],
   ["police", "obey", "All clear. The only suspect is this sandwich."]],
  [["naps", "rebel", "We rebel gently, from under a blanket."],
   ["pigeon", "obey", "The pigeon stands with the ruler. Near the ruler's chips."],
   ["goat", "rebel", "The Royal Goat heard the law and chose chaos."]],
];

export const officialId = (day: string, slot: number) =>
  createHash("sha256").update(`official:${day}:${slot}`).digest("hex").slice(0, 24);

export const linesFor = (day: string) => LINES[(startOf(day) / DAY_MS) % LINES.length];

/**
 * Posts today's official memes unless the day is already handled. Safe to run
 * from many requests at once: ids come from the date. Never throws.
 */
export async function postOfficials(law: string, day: string): Promise<void> {
  try {
    const db = await gameDb();
    // Marked once done, so memes an admin deletes stay deleted.
    if (await db.daily.findOne({ _id: day })) return;
    const midnight = startOf(day);
    const ids = [0, 1, 2].map((slot) => officialId(day, slot));
    // Someone already posted official memes by hand today: leave the day alone.
    const byHand = await db.memes.findOne({ official: true, createdAt: { $gte: midnight }, _id: { $nin: ids } });
    if (!byHand) {
      for (const [slot, [sticker, side, caption]] of linesFor(day).entries()) {
        const _id = ids[slot];
        const data = await readFile(path.join(process.cwd(), "public", "stickers", `${sticker}.jpg`));
        const meme: MemeDoc = {
          _id,
          uid: "official",
          author: CHARACTERS[sticker],
          official: true,
          caption,
          captionKey: `official:${_id}`, // never clashes with anyone's caption
          week: weekStart(midnight),
          createdAt: midnight + slot,
          upvotes: 0,
          verdict: side === "rebel" ? "GUILTY" : "COMPLIED",
          law,
          hasImage: true,
        };
        try {
          await db.images.updateOne({ _id }, { $setOnInsert: { data: new Binary(data), type: "image/jpeg" } }, { upsert: true });
          await db.memes.insertOne(meme);
        } catch (err) {
          if (!isDuplicate(err)) throw err; // another request got there first
        }
      }
    }
    await db.daily.updateOne({ _id: day }, { $setOnInsert: { _id: day } }, { upsert: true });
  } catch (err) {
    if (!isDuplicate(err)) console.error("official memes:", err); // retried on the next read
  }
}

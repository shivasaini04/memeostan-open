// Every day three official memes appear, on the first read of the day. The lines
// are written in advance and have to work under any decree the ruler invents.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Binary } from "mongodb";
import { gameDb, isDuplicate, type MemeDoc } from "./db";
import { DAY_MS, dayOf, weekStart } from "./time";

const CHARACTERS = {
  goat: "Royal Goat",
  potato: "Ministry of Potatoes",
  naps: "Department of Naps",
  pigeon: "Tax Pigeon",
  police: "Meme Police",
};

type Line = [sticker: keyof typeof CHARACTERS, side: "loyal" | "rebel", caption: string];

/** One row per day, then round again. Each row has both sides. */
export const LINES: [Line, Line, Line][] = [
  [["goat", "rebel", "The Royal Goat has read the decree. Then ate it."],
   ["potato", "loyal", "The Ministry fully supports this decree, having not read it."],
   ["naps", "rebel", "We will obey right after this nap. Do not wait up."]],
  [["pigeon", "loyal", "A wonderful decree. There is now a small fee for hearing it."],
   ["police", "rebel", "I was sent to enforce this. I have chosen lunch."],
   ["goat", "loyal", "The Royal Goat approves. Applause may be paid in snacks."]],
  [["naps", "loyal", "We obeyed in a dream. It went extremely well."],
   ["potato", "rebel", "The potatoes held a vote. They are staying underground."],
   ["pigeon", "rebel", "I do not follow decrees. I follow people holding fries."]],
  [["police", "loyal", "Everyone is obeying. I checked from this chair."],
   ["goat", "rebel", "My lawyer is also a goat. He ate the case."],
   ["potato", "loyal", "Effective immediately, every potato is very excited."]],
  [["pigeon", "loyal", "Loyalty noted. Loyalty taxed at thirty percent."],
   ["naps", "rebel", "Our official response: zzz."],
   ["police", "loyal", "I support the decree and whoever brings the snacks."]],
  [["goat", "loyal", "Bold decree. Crunchy, too. Ten out of ten."],
   ["police", "rebel", "I have investigated this decree. It seems suspicious."],
   ["potato", "rebel", "The Ministry has filed this decree under Mashed."]],
  [["naps", "loyal", "Fully loyal. Fully horizontal."],
   ["pigeon", "rebel", "The ruler forgot to feed the pigeons. This means war."],
   ["goat", "loyal", "I was going to rebel, but the palace has biscuits."]],
  [["potato", "loyal", "A potato of few words says: fine."],
   ["police", "loyal", "Great decree. I wrote it down on a doughnut."],
   ["naps", "rebel", "This decree was issued during nap hours. It does not count."]],
  [["pigeon", "loyal", "I obey. Please keep the receipt."],
   ["goat", "rebel", "No. Signed, a goat standing on the throne."],
   ["potato", "rebel", "We have been peeled by worse decrees than this."]],
  [["police", "rebel", "I tried to stop the rebels. Now I am their treasurer."],
   ["naps", "loyal", "We would cheer louder, but someone is sleeping."],
   ["pigeon", "rebel", "Your decree has been reviewed and pooped on."]],
  [["goat", "loyal", "Long live the ruler, and long live the ruler's snack drawer."],
   ["potato", "rebel", "The potatoes demand a second opinion."],
   ["police", "loyal", "All clear. The only suspect is this sandwich."]],
  [["naps", "rebel", "We rebel gently, from under a blanket."],
   ["pigeon", "loyal", "The pigeon stands with the ruler. Near the ruler's chips."],
   ["goat", "rebel", "The Royal Goat heard the decree and chose chaos."]],
];

export const officialId = (day: string, slot: number) =>
  createHash("sha256").update(`official:${day}:${slot}`).digest("hex").slice(0, 24);

export const linesFor = (day: string) => LINES[Math.floor(Date.parse(day) / DAY_MS) % LINES.length];

/**
 * Posts today's official memes unless the day is already handled. Safe to run
 * from many requests at once: ids come from the date. Never throws.
 */
export async function postOfficials(decree: string, t: number): Promise<void> {
  try {
    const db = await gameDb();
    const day = dayOf(t);
    // Marked once done, so memes an admin deletes stay deleted.
    if (await db.daily.findOne({ _id: day })) return;
    const midnight = Date.parse(day);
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
          week: weekStart(t),
          createdAt: midnight + slot,
          upvotes: 0,
          crownVotes: 0,
          verdict: side === "rebel" ? "GUILTY" : "COMPLIED",
          law: decree,
          reignId: null,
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

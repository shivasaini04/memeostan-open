// Words nobody may put in a law, and slurs nobody may post. Matching is whole
// word only, so "Niger", "snigger", "pakki" or "Scunthorpe" stay legal.

import { tokens } from "./text";

/** Refused everywhere. */
const SLURS = [
  "nigger", "nigga", "faggot", "kike", "gook", "wetback", "tranny", "paki", "retard", "retarded",
  "chinki", "chamar", "bhangi", "chuhra", "katua",
];

/** Refused in laws only: swearing is fine in an argument, not as the law of the land. */
const ABUSIVE = [
  "fag", "chink", "spic", "coon", "dyke", "hijra", "fuck", "fucker", "fucking", "motherfucker",
  "shit", "bitch", "cunt", "asshole", "bastard", "dick", "cock", "pussy", "penis", "vagina",
  "boobs", "whore", "slut", "rape", "rapist", "porn", "nazi", "hitler",
  "madarchod", "maderchod", "bhenchod", "behenchod", "benchod", "bhosdi", "bhosdike", "bhosadike",
  "bsdk", "chutiya", "chutiye", "chutia", "chut", "chod", "chodu", "gandu", "gaandu", "gaand",
  "lund", "loda", "lodu", "lauda", "lavda", "lawda", "randi", "raand", "jhant", "jhaant",
  "harami", "haramzada", "haramzadi", "kutiya",
];

// A letter may appear as written, or stretched to three or more extra ("fuuuck").
// Exactly one extra is left alone: "pakki" and "chhod" are ordinary Hindi.
const pattern = (words: string[]) =>
  new RegExp(
    `^(?:${words
      .map((w) => w.replace(/(.)\1*/g, (run, c) => `(?:${run}|${c}{${run.length + 2},})`))
      .join("|")})s?$`,
  );
const slur = pattern(SLURS);
const abusive = pattern([...SLURS, ...ABUSIVE]);

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g" };

/** Every reading of the text: plain, leetspeak, and s p a c e d  o u t letters. */
function readings(text: string): string[] {
  const symbols = text.replace(/[@$!|](?=[\p{L}\p{N}])/gu, (c) => (c === "@" ? "a" : c === "$" ? "s" : "i"));
  return [text, symbols].flatMap((s) => {
    const words = tokens(s).map((w) => (/[a-z]/.test(w) ? w.replace(/[013-57-9]/g, (d) => LEET[d]) : w));
    const spelled: string[] = [];
    let run = "";
    for (const w of [...words, ""]) {
      if (w.length === 1) run += w;
      else {
        if (run.length > 2) spelled.push(run);
        run = "";
      }
    }
    return [...words, ...spelled];
  });
}

export const hasSlur = (text: string) => readings(text).some((w) => slur.test(w));
export const isAbusive = (text: string) => readings(text).some((w) => abusive.test(w));

/** A link, an address, a handle or a phone number: ways to reach someone in real life. */
export function hasContact(text: string): boolean {
  const s = text.normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}/gu, "");
  return (
    /https?:|\bwww\./i.test(s) ||
    /[\p{L}\d-]\.(?:com|net|org|info|xyz|app|dev|link|site|online|shop)\b/iu.test(s) ||
    /[\p{L}\d-]\.(?:in|io|me|co|uk|us|gg|ly|tv|ru|de|fr)\b/u.test(s) || // lower case only: "I obey.In silence"
    /\bdot ?com\b/i.test(s) ||
    /@ ?[\p{L}_]/u.test(s) ||
    /(?:\p{Nd}[\s().+-]*){8}/u.test(s) ||
    /\b(?:insta|instagram|ig|snap|snapchat|telegram|whatsapp|discord) ?[:=]/i.test(s)
  );
}

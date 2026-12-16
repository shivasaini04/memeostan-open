// Caption cleaning and the folding used to compare words.

// Cyrillic/Greek letters that look like Latin ones. Applied only to words that
// already mix in Latin letters, so real Russian or Greek text is left alone.
const LOOKALIKES: Record<string, string> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t",
  у: "y", х: "x", і: "i", ј: "j", ѕ: "s", α: "a", ε: "e", ι: "i", κ: "k", ν: "v",
  ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
};
// Latin letters that NFKD does not split into letter + accent.
const PLAIN: Record<string, string> = { ø: "o", ł: "l", đ: "d", ħ: "h", ı: "i" };

/** Lowercase, without accents, invisible characters or look-alike tricks. */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    // Only the Latin/Greek/Cyrillic accent blocks: Hindi vowel signs must stay.
    .replace(/[\p{Default_Ignorable_Code_Point}̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/gu, "")
    .toLowerCase()
    .replace(/[øłđħı]/g, (c) => PLAIN[c])
    .replace(/[\p{L}\p{M}]+/gu, (w) =>
      /[a-z]/.test(w) ? [...w].map((c) => LOOKALIKES[c] ?? c).join("") : w,
    )
    .normalize("NFC");
}

/** Pieces for whole-word matching: "potato's" contains "potato". */
export const tokens = (s: string): string[] => fold(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Words as a person counts them: "don't" is one. */
export const wordCount = (s: string): number =>
  (fold(s).match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu) ?? []).length;

/** The caption as stored: no control or direction characters, single spaces. */
export function cleanCaption(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, "")
    .normalize("NFC")
    .trim();
}

export const isBlank = (s: string) => !s.replace(/[\s\p{Default_Ignorable_Code_Point}\p{M}]/gu, "");

/** Two captions with the same key are duplicates. */
export function captionKey(s: string): string {
  return tokens(s).join(" ") || fold(s).replace(/\s+/g, "");
}

// Law templates, the AI's prepared list, and the police.

import { fold, tokens, wordCount } from "./text";
import { DAY_MS } from "./time";
import type { Law, LawKind } from "./types";

type Template = [kind: LawKind, value: string];

export const PREPARED: Template[] = [
  ["require_word", "potato"], ["ban_word", "the"], ["max_words", "5"], ["no_letter", "e"],
  ["require_word", "goat"], ["ban_word", "lol"], ["require_word", "chai"], ["max_words", "3"],
  ["no_letter", "s"], ["require_word", "monday"], ["ban_word", "me"], ["require_word", "king"],
  ["max_words", "7"], ["ban_word", "when"], ["require_word", "banana"], ["no_letter", "a"],
  ["require_word", "sorry"], ["ban_word", "you"], ["max_words", "4"], ["require_word", "aunty"],
  ["no_letter", "o"], ["ban_word", "my"], ["require_word", "wifi"], ["max_words", "6"],
  ["require_word", "pigeon"], ["ban_word", "is"], ["no_letter", "t"], ["require_word", "samosa"],
  ["max_words", "2"], ["ban_word", "bro"], ["require_word", "moon"], ["no_letter", "i"],
  ["require_word", "goose"], ["ban_word", "and"], ["max_words", "8"], ["require_word", "nap"],
];

export function lawText(kind: LawKind, value: string): string {
  switch (kind) {
    case "ban_word": return `It is illegal to say "${value}".`;
    case "require_word": return `Every meme must mention "${value}".`;
    case "max_words": return `No meme may be longer than ${value} ${value === "1" ? "word" : "words"}.`;
    case "no_letter": return `The letter "${value.toUpperCase()}" is banned.`;
  }
}

/** Returns the clean value for a template, or null if it is not allowed. */
export function parseLaw(kind: unknown, value: unknown): { kind: LawKind; value: string } | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const v = String(value).trim().normalize("NFC").toLowerCase();
  switch (kind) {
    case "ban_word":
    case "require_word":
      return /^\p{L}[\p{L}\p{M}]{1,19}$/u.test(v) && tokens(v).length === 1 ? { kind, value: v } : null;
    case "max_words":
      return /^([1-9]|[12][0-9]|30)$/.test(v) ? { kind, value: v } : null;
    case "no_letter":
      return /^[a-z]$/.test(v) ? { kind, value: v } : null;
    default:
      return null;
  }
}

/** Launch days get easy, obvious laws; every other day follows the list. */
const OPENING: Record<string, Template> = {
  "2026-12-16": ["require_word", "potato"],
  "2026-12-17": ["require_word", "goat"],
  "2026-12-18": ["require_word", "banana"],
};

/** The law the AI picks: the same for everyone on a given UTC day. */
export function aiLaw(day: string): Law {
  const [kind, value] = OPENING[day] ?? PREPARED[Math.floor(Date.parse(day) / DAY_MS) % PREPARED.length];
  return { day, kind, value, text: lawText(kind, value), by: null };
}

export function judge(law: Pick<Law, "kind" | "value">, caption: string): "COMPLIED" | "GUILTY" {
  const has = () => tokens(caption).includes(fold(law.value));
  const ok =
    law.kind === "ban_word" ? !has()
    : law.kind === "require_word" ? has()
    : law.kind === "max_words" ? wordCount(caption) <= Number(law.value)
    : !fold(caption).includes(law.value);
  return ok ? "COMPLIED" : "GUILTY";
}

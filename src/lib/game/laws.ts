// Laws: what the ruler may write, and what the palace says when nobody does.

import { GameError } from "./errors";
import { MAIN_LAWS } from "./palace";
import { cleanText, isBlank } from "./text";
import { DAY_MS, startOf } from "./time";
import { hasContact, hasSlur, isAbusive } from "./words";

/** The palace's pick for a day: the same for everyone on a given UTC day. */
export const palaceLaw = (day: string): string => MAIN_LAWS[(startOf(day) / DAY_MS) % MAIN_LAWS.length][0];

/** A law as it will be stored: one line of 3 to 120 characters, or null. */
export function parseLaw(input: unknown): string | null {
  if (typeof input !== "string" || /[\n\r\u2028\u2029]/.test(input.trim())) return null;
  const text = cleanText(input);
  const length = [...text].length;
  return length >= 3 && length <= 120 && !isBlank(text) ? text : null;
}

/** A law as a ruler may make it. */
export function checkLaw(input: unknown): string {
  const text = parseLaw(input);
  if (!text) throw new GameError(400, "A law is one line of 3 to 120 characters.");
  if (isAbusive(text)) throw new GameError(400, "Not even in Memeostan. Try other words.");
  if (hasContact(text)) throw new GameError(400, "No links, handles or numbers in a law.");
  return text;
}

/** What a citizen says: a comeback, a ruler's defence or a line in an argument. */
export function checkLine(input: unknown, max: number): string {
  const text = typeof input === "string" ? cleanText(input) : "";
  if (isBlank(text) || [...text].length > max) throw new GameError(400, `Write 1 to ${max} characters.`);
  if (hasSlur(text)) throw new GameError(400, "No slurs in Memeostan.");
  if (hasContact(text)) throw new GameError(400, "No links, handles or phone numbers. Nobody here knows who you are.");
  return text;
}
export const COMEBACK_MAX = 100;

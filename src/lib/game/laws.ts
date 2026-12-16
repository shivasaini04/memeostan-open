// Decrees: what the ruler may write, and what the palace says when nobody does.

import { cleanCaption, isBlank } from "./text";
import { DAY_MS } from "./time";
import type { Law } from "./types";

export const PREPARED: string[] = [
  "Everyone must praise the Royal Goat.",
  "Confess your laziest crime.",
  "Explain why you are late. Lie boldly.",
  "Show us your most useless talent.",
  "Defend the worst food you love.",
  "Thank the ruler like your wifi depends on it.",
  "Invent a new national holiday.",
  "Report your pet for suspicious behaviour.",
  "Apologise to something in your room.",
  "Pitch a terrible business idea.",
  "What did you pretend to understand today?",
  "Name the true villain of Monday mornings.",
  "Propose a tax on something annoying.",
  "Describe your day as a weather warning.",
  "Every citizen must brag about something tiny.",
  "Write the excuse you will use tomorrow.",
  "Declare war on one household object.",
  "What would a pigeon do if it ran the country?",
  "Admit which chore you have been avoiding.",
  "Sell us your city in one honest line.",
  "Give a royal title to your best friend.",
  "Announce your nap like breaking news.",
  "What should be illegal before 9 am?",
  "Praise your leftovers as a royal feast.",
  "Share the advice you give and never follow.",
  "Rename a month. Justify yourself.",
  "Your phone has filed a complaint. What is it?",
  "Recommend the new national snack.",
  "Show your loyalty to chai, or explain yourself.",
  "Name one thing adults only pretend to enjoy.",
  "What is your most dramatic small problem?",
  "Design the flag of your bed.",
  "Tell the nation what your alarm clock deserves.",
  "Confess the last thing you googled in panic.",
  "Appoint an animal as finance minister.",
  "Describe your wallet without crying.",
];

/** Launch day gets a fixed decree; every other day follows the list. */
const OPENING: Record<string, string> = { "2026-12-16": "Everyone must praise the Royal Goat." };

/** The palace's pick: the same for everyone on a given UTC day. */
export function palaceLaw(day: string): Law {
  const text = OPENING[day] ?? PREPARED[Math.floor(Date.parse(day) / DAY_MS) % PREPARED.length];
  return { day, text, by: null };
}

/** A ruler's decree as it will be stored: one line of 3 to 120 characters, or null. */
export function parseDecree(input: unknown): string | null {
  if (typeof input !== "string" || /[\n\r\u2028\u2029]/.test(input.trim())) return null;
  const text = cleanCaption(input);
  const length = [...text].length;
  return length >= 3 && length <= 120 && !isBlank(text) ? text : null;
}

// Laws: what the ruler may write, and what the palace says when nobody does.

import { GameError } from "./errors";
import { cleanText, isBlank } from "./text";
import { DAY_MS, startOf } from "./time";
import { hasContact, isAbusive } from "./words";

/** Small things people really argue about. No politics, faith, sex, caste, nation or real people. */
export const PREPARED: string[] = [
  "You must show your partner your phone.",
  "Voice messages over one minute are banned.",
  "Whoever invites pays the whole bill.",
  "Whoever cooks never washes the dishes.",
  "Nobody may recline their seat on a plane.",
  "Work messages after 6 pm are illegal.",
  "You must reply to every text within one hour.",
  "You may not stay friends with your ex.",
  "Shoes come off at the front door. No exceptions.",
  "You must tell a friend if you dislike their partner.",
  "Phones are banned at the dinner table.",
  "You must tell your coworkers your salary.",
  "Replying with just “k” is a crime.",
  "Arrive ten minutes late and you pay for everyone.",
  "Weddings are for adults only. No kids.",
  "Pets may not sleep in your bed.",
  "Spoilers are legal one week after the show comes out.",
  "Lending money to friends is banned.",
  "Couples must share their live location.",
  "Food in the office fridge belongs to everyone after two days.",
  "You must answer phone calls. No “text me instead”.",
  "The middle seat gets both armrests.",
  "Cameras must stay on in every video call.",
  "Couples must share one bank account.",
  "No surprise visits. Guests must text first.",
  "The biggest bedroom must pay the most rent.",
  "Cancel plans on the same day and you pay a fine.",
  "Parents may not post photos of their kids online.",
  "Tipping is banned. Put it in the price.",
  "Read receipts must stay on for everyone.",
  "No talking to anyone before 9 am.",
  "You must finish everything on your plate.",
  "Everyone must go back to the office.",
  "Giving away a present you got is legal.",
  "The person who asked pays for the first date.",
  "Group chats with more than ten people are banned.",
  "Taking a bite of your partner's food without asking is theft.",
  "If you borrow something for a year, it is yours.",
  "Parents may read their teenager's messages.",
  "Nobody over 25 gets a birthday party.",
  "Whoever pays the bill controls the air conditioner.",
  "No photos of food before the first bite.",
  "Wedding gifts must be cash.",
  "Waking a sleeping person is a crime.",
  "You must hold the lift for anyone who is running.",
  "Couples must go to bed at the same time.",
  "The last slice goes to whoever paid.",
  "Everyone must quit social media for one day a week.",
];

/** The palace's pick: the same for everyone on a given UTC day. */
export const palaceLaw = (day: string): string => PREPARED[(startOf(day) / DAY_MS) % PREPARED.length];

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

// What people argue about: today's law, and five side topics a day from the palace.

import { createHash } from "node:crypto";
import type { ThroneDoc } from "./db";
import { GameError } from "./errors";
import { DAY_MS, startOf } from "./time";

/** Small things people split over. Light: no politics, religion, sex, groups or real people. */
export const TOPICS: string[] = [
  "Pineapple on pizza is banned.",
  "You may read a message and answer it the next day.",
  "Splitting the bill means equal shares, whatever you ordered.",
  "Flatmates must ask before having someone stay the night.",
  "You may not hold a place in a queue for a friend.",
  "Asking for ketchup in a good restaurant is an insult.",
  "Speakerphone calls in public cost you your phone for a day.",
  "You must tell your date on the same day if you will not see them again.",
  "Dirty dishes may stay in the sink overnight.",
  "Best friends must tell you when you look bad.",
  "Whoever wakes up first decides the volume.",
  "You may eat grapes in the shop before you pay.",
  "Muting a friend without telling them is a betrayal.",
  "The driver picks the music. Passengers get no say.",
  "Being five minutes late is being on time.",

  "Leftovers belong to whoever finds them first.",
  "You must delete your dating apps after the third date.",
  "Voice messages are ruder than phone calls.",
  "The flat stays at 20 degrees. Cold people wear a jumper.",
  "People with one item go to the front of the queue.",
  "You must share your streaming password with your friends.",
  "Raisins have no place in rice.",
  "You may leave a party without saying goodbye.",
  "Posting a photo needs a yes from everyone in it.",
  "Flatmates split the cleaner, even the tidy one.",
  "Coffee with more than one sugar is dessert.",
  "You may look up a date online before you meet.",
  "Borrowed clothes come back washed and ironed, or not at all.",
  "Standing up before the plane doors open is a crime.",
  "Friends must help you move house. Pizza is enough payment.",

  "Tea goes in before the milk. Always.",
  "You may cancel plans because you do not feel like it.",
  "Double texting is perfectly fine.",
  "Shared fridges need a name on every item.",
  "You may add salt before you taste the food.",
  "Couples must show each other their search history.",
  "Dates should be coffee first, never dinner.",
  "Guests must offer to wash up, and hosts must say yes.",
  "Headphones on means nobody may talk to you.",
  "A friend who owes you money must pay before they go on holiday.",
  "Music at home ends at 10 pm, even on Saturdays.",
  "Pizza may be eaten with a knife and fork.",
  "Your friend’s ex is off limits for ever.",
  "Shops may not play any music.",
  "You may ask for the recipe, and the cook must tell the truth.",

  "You must offer your seat to anyone who looks tired.",
  "Couples may not sit on the same side of the table.",
  "The person with the car never pays for parking.",
  "Breakfast for dinner is not a real dinner.",
  "You must answer “are you angry?” honestly.",
  "Laundry left in the machine for an hour may be taken out by anyone.",
  "Screenshots of private chats may never be shown to others.",
  "Food delivery is banned if there is food at home.",
  "Wedding guests may wear white.",
  "Ghosting is allowed after one bad date.",
  "You may join a queue late if you ask nicely.",
  "Flatmates must eat together once a week.",
  "No phones in the bedroom. For anyone.",
  "Guests must eat what they are served.",
  "You may wear the same outfit two days in a row.",

  "Presents must be opened in front of the person who gave them.",
  "Cereal is better without milk.",
  "You may tell one person any secret you are told.",
  "Dogs are welcome in every restaurant.",
  "Whoever says “I don’t mind” loses the right to complain.",
  "Kissing on the first date is too soon.",
  "Shared flats need a cleaning rota with fines.",
  "You may put your bag on the seat next to you until someone asks.",
  "Spicy food must be served spicy, even to guests.",
  "Old friends come before new partners.",
  "The window seat decides if the blind stays open.",
  "You must say how much your rent is when a friend asks.",
  "Crisps are banned in the cinema.",
  "Matching outfits for couples are banned.",
  "Sleeping until noon on Sunday is a waste of a day.",
];

const PER_DAY = 5;

export const topicId = (text: string) => createHash("sha256").update(`topic:${text}`).digest("hex").slice(0, 12);

/** The day's five, then the next five tomorrow, and round again. */
export function topicsFor(day: string): { id: string; law: string }[] {
  const turns = Math.ceil(TOPICS.length / PER_DAY);
  const start = ((startOf(day) / DAY_MS) % turns) * PER_DAY;
  return TOPICS.slice(start, start + PER_DAY).map((law) => ({ id: topicId(law), law }));
}

/** The day's own law goes by this name. */
export const MAIN = "law";

export function findTopic(d: ThroneDoc, id: unknown): { id: string; law: string } {
  const topic = id === MAIN ? { id: MAIN, law: d.law } : topicsFor(d._id).find((x) => x.id === id);
  if (!topic) throw new GameError(404, "Nobody argues about that today.");
  return topic;
}

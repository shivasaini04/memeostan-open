// Palace laws for the stack: something to judge before citizens have written much.
// They are always labelled "Palace" and can never take the throne. Each keeps one
// record for good, so the percentages shown on it are the real total.

import { createHash } from "node:crypto";
import { DAY_MS, startOf } from "./time";

export const FILLER: string[] = [
  "Every meeting must end with applause.",
  "Mondays start at noon.",
  "Cats may sit in any chair, even yours.",
  "Saying “five minutes” means exactly five minutes.",
  "Socks must be sold in threes.",
  "Nobody may clap when the plane lands.",
  "Every fridge must hold one emergency dessert.",
  "Naps are a valid reason to miss work.",
  "The word “literally” may be used once a week.",
  "Pigeons have right of way on the pavement.",
  "Saying “I’m on my way” from bed is illegal.",
  "Every sneeze must be rated out of ten.",
  "Ice cream is a breakfast food.",
  "Every lift must play a dance song.",
  "You must wave back, even if it was not for you.",

  "A chair covered in clothes counts as a wardrobe.",
  "Everyone gets one dramatic exit a week.",
  "Dogs may attend all meetings.",
  "You may be late if you bring snacks.",
  "Every recipe must start with the recipe.",
  "Walking slowly in the middle of the path needs a licence.",
  "Nobody may say “quick question” before lunch.",
  "Lost pens become public property.",
  "Every “reply all” costs you a round of snacks.",
  "Soup counts as a drink.",
  "Blankets may be worn to work.",
  "You must bow when the pizza arrives.",
  "Karaoke settles every argument.",
  "Supermarket trolleys must go straight.",
  "A bad haircut earns a day off.",

  "Whoever wakes up first makes tea for everyone.",
  "Bubble wrap must be shared equally.",
  "Every town must have one very long slide.",
  "You must name your houseplants and greet them.",
  "Sandwiches must be cut into triangles.",
  "If you hum it, you must finish the song.",
  "The alarm clock must apologise first.",
  "Nobody may whistle before 10 am.",
  "Every birthday cake must have a backup cake.",
  "Grown-ups get gold stars for paying bills.",
  "Every pocket must contain a small surprise.",
  "Passwords must forgive one wrong letter.",
  "Every cushion fort is protected by law.",
  "Queues must sing together after ten minutes.",
  "Ducks get the first bite of every picnic.",

  "Whoever says “trust me” must explain the plan first.",
  "Cold fries may be left behind. Nobody will judge.",
  "Every door must say push or pull in giant letters.",
  "A biscuit must survive four seconds in tea.",
  "You must compliment one stranger’s shoes every day.",
  "Losing at a board game must be on the news.",
  "Nobody may ask a sleeping person if they are asleep.",
  "Every car trip needs an official snack officer.",
  "Dancing at a red light is compulsory.",
  "One sock with a hole is fine. Two is a crime.",
  "Every printer must pass a behaviour test.",
  "Escalators are for standing and thinking. No walking.",
  "The longest phone cable gets the good seat.",
  "Villain laughs must be practised daily.",
  "A joke may be told twice, but never three times.",

  "Umbrellas must be returned with a thank-you note.",
  "All stairs must have a fun way down.",
  "Every group photo needs one person looking the wrong way.",
  "Saying “no offence” means one minute on the naughty chair.",
  "Every remote control must come when it is called.",
  "Crisp packets may only be opened loudly. Own it.",
  "Small talk about the weather must include a forecast.",
  "Homework must be explained to a duck first.",
  "Winter ends when you say so.",
  "If toast lands butter side down, you get new toast.",
  "Every bag must have one pocket you can actually find.",
  "Whoever finishes the jar must wash the jar.",
  "The squeakiest chair gets a name.",
  "Every weekend must have a spare day.",
  "Whoever picks the film may not fall asleep during it.",
];

const PER_DAY = 15;

export const fillerId = (text: string) => createHash("sha256").update(`palace:${text}`).digest("hex").slice(0, 24);

/** The day's 15, then the next 15 tomorrow, and round again. */
export function fillerFor(day: string): string[] {
  const turns = Math.ceil(FILLER.length / PER_DAY);
  const start = ((startOf(day) / DAY_MS) % turns) * PER_DAY;
  return FILLER.slice(start, start + PER_DAY);
}

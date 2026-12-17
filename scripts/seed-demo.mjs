// Resets the local demo and fills it with a day in full swing.
//   node scripts/seed-demo.mjs
// Works only on the database memeostan_dev of a MongoDB on this machine.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/memeostan_dev";
const { protocol, hostname, pathname } = new URL(uri);
if (protocol !== "mongodb:" || !["127.0.0.1", "localhost"].includes(hostname) || pathname !== "/memeostan_dev") {
  console.error("Refused: this deletes the game's data, so it only runs on mongodb://127.0.0.1/memeostan_dev");
  process.exit(1);
}

const DAY = 86_400_000;
const now = Date.now();
const midnight = Math.floor(now / DAY) * DAY;
const day = (n) => new Date(midnight + n * DAY).toISOString().slice(0, 10);
const uid = (n) => n.toString(16).padStart(32, "0");
const id = (kind, n) => `${kind}${n.toString(16).padStart(23, "0")}`;
/** A moment of today that has already passed, however early it is: 0 = midnight, 1 = now. */
const at = (part) => Math.floor(midnight + (now - midnight) * part);
// Every seeded citizen has a network of their own, so local visitors keep their full limit.
const ip = (n) => `seed-${n}`;

const NAMES = [
  "Crispy Mango 42", "Sneaky Walrus 17", "Humble Pickle 88", "Turbo Biscuit 23", "Feral Noodle 61", "Soggy Samosa 12", "Mighty Cactus 35",
  "Grumpy Goose 70", "Royal Turnip 54", "Sleepy Paratha 29", "Suspicious Pigeon 93", "Wobbly Capybara 16", "Spicy Goblin 77", "Confused Buffalo 48",
  "Forbidden Potato 31", "Dramatic Raccoon 65", "Crispy Goose 84", "Sneaky Samosa 39", "Humble Walrus 56", "Turbo Pigeon 21", "Feral Pickle 90",
  "Soggy Cactus 44", "Mighty Noodle 13", "Grumpy Biscuit 67", "Royal Goblin 58", "Sleepy Mango 75", "Suspicious Turnip 26", "Wobbly Paratha 82",
];
const FACES = ["frog", "mango", "pigeon", "octopus", "potato", "cactus", "cat", "duck", "badger", "ghost", "snail", "raccoon"];
const N = NAMES.length;
const RULER = 1;

const LAW = "You must reply to every text within one hour.";
// Voters are 2 to 26: these 11 obey, the other 14 rebel.
const obeys = (n) => n % 2 === 0 && n <= 22;

// Finished arguments, the oldest first: [topic, who opened, their side, who answered, judges for each, lines in turns]
const FIGHTS = [
  [LAW, 3, "rebel", 4, 4, 9, [
    "My mother texts me a photo of a cloud. What do I reply?",
    "“Nice cloud, Mum.” Four seconds. You had fifty-nine minutes left.",
    "Then she sends the next cloud.",
    "So you get a loving mother and a weather report. Where is the problem?",
    "There are eleven clouds now. I have a job.",
    "You just sent three texts to a stranger about clouds. Call her.",
  ]],
  [LAW, 6, "obey", 5, 6, 7, [
    "You take your phone to the toilet. You have time to reply.",
    "That is exactly when I do not want to talk to my boss.",
    "Your boss does not know where you are.",
    "My boss asked why it echoes.",
    "Then text. The law says text.",
    "The law ends my only ten minutes of peace.",
  ]],
  [LAW, 7, "rebel", 8, 8, 7, [
    "I sleep eight hours. That makes me a criminal eight times a night.",
    "Reply “good night” and the conversation is over. That is what it is for.",
    "Some people answer “good night” with “wait, one more thing”.",
    "Those people go to prison first. I am not a monster.",
    "So you agree the law needs an exception.",
    "I agree it needs more prisons.",
  ]],
  [LAW, 10, "obey", 9, 5, 3, [
    "My ex took three days to write “k”. An hour is generous.",
    "With this law you would have got the “k” three days earlier.",
    "And been over it three days earlier. Thank you for making my point.",
    "I will tell my therapist about this.",
  ]],
  [LAW, 11, "rebel", 12, 4, 3, [
    "If I reply at once, people think I have no life.",
    "You are defending one hour on the internet. People know.",
    "And you answered me in nine seconds.",
    "As a good citizen. You are welcome.",
    "Nine seconds is not loyalty. It is loneliness.",
    "It can be both.",
  ]],
  ["Crisps are banned in the cinema.", 13, "obey", 14, 2, 4, [
    "Crisps are the only snack with its own soundtrack.",
    "It was a car chase. You heard me chew over a car chase?",
    "I heard you open the bag during the funeral.",
    "I was grieving. People eat at funerals.",
    "Nobody at a funeral licks their fingers and says “mmm, paprika”.",
    "You never met my uncle.",
  ]],
  ["You must say how much your rent is when a friend asks.", 19, "obey", 20, 1, 2, [
    "If nobody says their rent, only landlords know the truth.",
    "If I say mine, my friends will start bringing me food.",
    "Is it that high?",
    "I can touch the stove from my bed.",
    "That is an open kitchen. They charge extra for that.",
    "They did. That is why I am not telling you.",
  ]],
  ["Matching outfits for couples are banned.", 16, "rebel", 15, 2, 2, [
    "We wear matching jumpers so that we find each other in a crowd.",
    "Look for the one who is embarrassed.",
    "At the airport it saved us. Twice.",
    "From what? Being let on the plane?",
    "From losing each other. Some of us have someone to lose.",
    "That hurt. I am buying two jumpers, for me and my cat.",
  ]],
  ["The window seat decides if the blind stays open.", 21, "rebel", 22, 1, 1, [
    "I got the middle seat. At least let me have the sky.",
    "The sky comes with the window. You get two armrests.",
    "I get none. The aisle has a man with a dream and an elbow.",
    "Then argue with the elbow.",
    "Open the blind or I will tell you about my podcast.",
    "What a lovely sky. Please, look.",
  ]],
  ["Sleeping until noon on Sunday is a waste of a day.", 17, "rebel", 18, 1, 0, [
    "By noon I have done nine hours of work on my face.",
    "By noon I have run, cooked and read a book.",
    "And told everyone. That is the worst part, for us.",
    "At least I saw the sun.",
    "I see it too, at the other end. It goes down. Very pretty.",
    "The shops close at six. Enjoy your dinner of mustard.",
  ]],
];

// Opening lines that wait for an answer. Nobody is behind them, so nobody will write back.
const WAITING = [
  [RULER, "obey", "If you can post a story, you can reply."],
  [2, "obey", "I saw the three dots. You typed, you stopped. Finish what you started."],
  [23, "rebel", "I have 214 unread messages and I have never felt so free."],
  [25, "rebel", "I reply within seconds. In my head. Beautifully."],
];
// The same for the side topics, four for each day: [topic, side, line]
const SIDE_LINES = [
  ["Pineapple on pizza is banned.", "obey", "Fruit on pizza is a salad that lost its way."],
  ["You may read a message and answer it the next day.", "rebel", "You read it. I saw you read it. The ticks are blue."],
  ["Splitting the bill means equal shares, whatever you ordered.", "obey", "If you wanted to pay for one soup, you should have eaten alone."],
  ["Flatmates must ask before having someone stay the night.", "rebel", "I pay rent. The bed is mine, and so is whoever snores in it."],

  ["Asking for ketchup in a good restaurant is an insult.", "rebel", "If the chef is hurt by a tomato, the chef needs a hug."],
  ["Speakerphone calls in public cost you your phone for a day.", "obey", "I know everything about your sister’s divorce. Give me my bus ride back."],
  ["You must tell your date on the same day if you will not see them again.", "rebel", "Let me hope until Tuesday. It was the best part of the date."],
  ["Best friends must tell you when you look bad.", "obey", "I wore that hat to four weddings. FOUR. Nobody said a word."],

  ["Whoever wakes up first decides the volume.", "rebel", "My flatmate wakes up at five. With a blender."],
  ["You may eat grapes in the shop before you pay.", "obey", "It is not stealing. It is quality control."],
  ["Muting a friend without telling them is a betrayal.", "rebel", "I muted my best friend two years ago. We have never been closer."],
  ["The driver picks the music. Passengers get no say.", "obey", "My car, my whale sounds."],

  ["Leftovers belong to whoever finds them first.", "obey", "The fridge is the sea, and I am a fisherman."],
  ["You must delete your dating apps after the third date.", "rebel", "I only keep the app for the jokes. And the people."],
  ["Voice messages are ruder than phone calls.", "obey", "Four minutes and eleven seconds, and the answer was “yes”."],
  ["The flat stays at 20 degrees. Cold people wear a jumper.", "rebel", "I wear two jumpers and a hat. I can see my breath in the kitchen."],

  ["You must share your streaming password with your friends.", "obey", "You share your opinion on every series. Share the password too."],
  ["Raisins have no place in rice.", "rebel", "A raisin in rice is a small surprise. You are afraid of joy."],
  ["You may leave a party without saying goodbye.", "obey", "My last goodbye took fifty minutes. I was wearing my coat."],
  ["Posting a photo needs a yes from everyone in it.", "rebel", "If we wait until everyone likes their chin, I can post it in 2040."],

  ["Coffee with more than one sugar is dessert.", "obey", "Three sugars and cream? Put a candle in it and sing."],
  ["You may look up a date online before you meet.", "rebel", "I said hello to the dog by name. I had never met the dog."],
  ["Borrowed clothes come back washed and ironed, or not at all.", "obey", "My shirt came back with a stain and a new personality."],
  ["Standing up before the plane doors open is a crime.", "rebel", "My legs have been folded for nine hours. Let them live."],

  ["Tea goes in before the milk. Always.", "obey", "Milk first is how you spot someone raised by wolves."],
  ["You may cancel plans because you do not feel like it.", "rebel", "I had already shaved my legs. Both of them."],
  ["Double texting is perfectly fine.", "obey", "The first text was the trailer. The second is the film."],
  ["Shared fridges need a name on every item.", "rebel", "I will not write my name on an egg."],

  ["Couples must show each other their search history.", "obey", "If you hide “can a pigeon fall in love”, we have bigger problems."],
  ["Dates should be coffee first, never dinner.", "rebel", "I did not put on these shoes for a flat white."],
  ["Guests must offer to wash up, and hosts must say yes.", "obey", "You ate three plates. Meet the sink."],
  ["Headphones on means nobody may talk to you.", "rebel", "The kitchen was on fire. You said “one second”."],

  ["Music at home ends at 10 pm, even on Saturdays.", "obey", "Your bass lives in my wardrobe now."],
  ["Pizza may be eaten with a knife and fork.", "rebel", "You were born with ten forks. They are on your hands."],
  ["Your friend’s ex is off limits for ever.", "obey", "There are eight billion people. Skip one."],
  ["Shops may not play any music.", "rebel", "Without the sad piano I would never have bought this lamp."],

  ["You must offer your seat to anyone who looks tired.", "obey", "I look tired at all times. At last, a law for me."],
  ["Couples may not sit on the same side of the table.", "rebel", "We share one brain and one plate. We need one bench."],
  ["The person with the car never pays for parking.", "obey", "I drove, I listened to you, I found the spot. Two euros, please."],
  ["Breakfast for dinner is not a real dinner.", "rebel", "Pancakes do not know what time it is."],

  ["Laundry left in the machine for an hour may be taken out by anyone.", "obey", "Your socks had their hour of fame. Next."],
  ["Screenshots of private chats may never be shown to others.", "rebel", "Then how will my friends decide what I answer?"],
  ["Food delivery is banned if there is food at home.", "obey", "There is half an onion at home. That is a dinner with a story."],
  ["Wedding guests may wear white.", "rebel", "It is one day. One. You own other shirts."],

  ["You may join a queue late if you ask nicely.", "obey", "“Excuse me, I belong to this queue.” Works every time."],
  ["Flatmates must eat together once a week.", "rebel", "We share a toilet. Let us keep some mystery."],
  ["No phones in the bedroom. For anyone.", "obey", "Last night my partner liked my post. From the other pillow."],
  ["Guests must eat what they are served.", "rebel", "It was moving. I do not finish things that are moving."],

  ["Presents must be opened in front of the person who gave them.", "obey", "I want to see your face when you meet the candle."],
  ["Cereal is better without milk.", "rebel", "Dry cereal is gravel with a cartoon on the box."],
  ["You may tell one person any secret you are told.", "obey", "A secret gets lonely. It needs one friend."],
  ["Dogs are welcome in every restaurant.", "rebel", "A labrador looked at my dinner, and I gave it to him out of fear."],

  ["Kissing on the first date is too soon.", "obey", "I do not even know what you think of raisins."],
  ["Shared flats need a cleaning rota with fines.", "rebel", "I owe the rota ninety euros, and it is Tuesday."],
  ["You may put your bag on the seat next to you until someone asks.", "obey", "My bag has had a long day too."],
  ["Spicy food must be served spicy, even to guests.", "rebel", "My last guest cried, thanked me and moved to another city."],

  ["The window seat decides if the blind stays open.", "obey", "I booked this seat in March. I have trained for this blind."],
  ["You must say how much your rent is when a friend asks.", "rebel", "Ask my age. Ask my weight. Leave my rent alone."],
  ["Crisps are banned in the cinema.", "obey", "I paid to hear the film, not your jaw."],
  ["Matching outfits for couples are banned.", "rebel", "We look like a very small football team, and we are winning."],
];

// The game's own list, so that the demo has the same five side topics as the day it runs on.
const source = readFileSync(new URL("../src/lib/game/topics.ts", import.meta.url), "utf8");
const TOPICS = [...source.slice(source.indexOf("TOPICS: string[] = ["), source.indexOf("\n];")).matchAll(/^ {2}("[^"]*"),$/gm)].map((m) => JSON.parse(m[1]));
const start = ((midnight / DAY) % Math.ceil(TOPICS.length / 5)) * 5;
const todays = TOPICS.slice(start, start + 5);
const topicId = (text) => (text === LAW ? "law" : createHash("sha256").update(`topic:${text}`).digest("hex").slice(0, 12));
for (const [text] of [...FIGHTS, ...SIDE_LINES]) if (text !== LAW && !TOPICS.includes(text)) throw new Error(`No such topic: ${text}`);

const client = await new MongoClient(uri).connect();
const db = client.db();
for (const { name } of await db.listCollections().toArray()) {
  if (name.startsWith("g_")) await db.collection(name).deleteMany({});
}

await db.collection("g_players").insertMany(
  NAMES.map((name, i) => ({ _id: uid(i + 1), name, face: FACES[(i * 5) % FACES.length], createdAt: midnight - 4 * DAY })),
);

const ruler = { rulerUid: uid(RULER), rulerName: NAMES[0], since: midnight - 2 * DAY, lawBy: NAMES[0], lawUid: uid(RULER) };
const before = { rulerUid: uid(2), rulerName: NAMES[1], since: midnight - 5 * DAY, lawBy: NAMES[1], lawUid: uid(2) };
const held = { end: "held", rulerUid: uid(RULER), ruler: NAMES[0], nextUid: uid(RULER), next: NAMES[0] };
await db.collection("g_throne").insertMany([
  { _id: day(-3), ...before, law: "Pets may not sleep in your bed." },
  {
    _id: day(-2), ...ruler, law: "Nobody over 25 gets a birthday party.",
    last: { obey: 9, rebel: 14, end: "revolt", rulerUid: uid(2), ruler: NAMES[1], nextUid: uid(RULER), next: NAMES[0], wins: 3 },
  },
  { _id: day(-1), ...ruler, law: "Whoever cooks never washes the dishes.", last: { obey: 13, rebel: 8, ...held } },
  { _id: day(0), ...ruler, law: LAW, last: { obey: 15, rebel: 9, ...held } },
]);

// 25 votes on today's law: 11 obey, 14 rebel.
await db.collection("g_ballots").insertMany(
  Array.from({ length: 25 }, (_, i) => ({
    _id: `${day(0)}:${uid(i + 2)}`, day: day(0), uid: uid(i + 2), ip: ip(i + 2), slot: 0, side: obeys(i + 2) ? "obey" : "rebel", at: at(0.1 + i / 50),
  })),
);

const other = { a: "b", b: "a", obey: "rebel", rebel: "obey" };
const fights = FIGHTS.map(([law, a, aSide, b, forA, forB, lines], i) => {
  const endedAt = at(0.3 + i * 0.05);
  const last = at(0.295 + i * 0.05);
  const judged = forA + forB;
  const winner = judged >= 3 && forA !== forB ? (forA > forB ? "a" : "b") : null;
  const uids = { a: uid(a), b: uid(b) };
  return {
    _id: id("a", i + 1), day: day(0), topic: topicId(law), law, ...uids, aSide, turn: lines.length % 2 ? "b" : "a",
    lines: lines.map((text, k) => ({ by: k % 2 ? "b" : "a", text, at: last - (lines.length - 1 - k) * 1000 })),
    status: "over", end: lines.length === 6 ? "full" : "silence", last, endedAt, touched: at(0.96), judged, forA,
    ...(winner ? { winner, winnerUid: uids[winner], loserUid: uids[other[winner]], wonAt: at(0.96) } : {}),
  };
});
const verdicts = FIGHTS.flatMap(([, a, , b, forA, forB], i) => {
  // Others than the two of them, starting from a different one each time.
  const judges = Array.from({ length: N }, (_, k) => ((i * 7 + k) % N) + 1).filter((n) => n !== a && n !== b).slice(0, forA + forB);
  return judges.map((n, k) => ({
    _id: `${id("a", i + 1)}:${uid(n)}`, fightId: id("a", i + 1), uid: uid(n), ip: ip(n), slot: 0, pick: k < forA ? "a" : "b", at: at(0.82 + k / 120),
  }));
});
const sideLines = SIDE_LINES.filter(([law]) => todays.includes(law)).map(([law, side, text], i) => [[24, 26, 4, 9][i], side, text, law]);
const waiting = [...WAITING.map((w) => [...w, LAW]), ...sideLines].map(([who, aSide, text, law], i) => ({
  _id: id("c", i + 1), day: day(0), topic: topicId(law), law, a: uid(who), aSide, lines: [{ by: "a", text, at: at(0.9 + i / 100) }],
  turn: "b", status: "waiting", last: at(0.9 + i / 100), touched: at(0.9 + i / 100), judged: 0, forA: 0,
}));
await db.collection("g_fights").insertMany([...fights, ...waiting]);
await db.collection("g_verdicts").insertMany(verdicts);
await client.close();
console.log(`Seeded memeostan_dev: ${NAMES[0]} rules, 25 votes, ${fights.length} finished arguments, ${waiting.length} waiting lines.`);

// Resets the local demo and fills it with a day in full swing.
//   node scripts/seed-demo.mjs
// Works only on the database memeostan_dev of a MongoDB on this machine.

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

// [law, writer, obey, rebel]
const LAWS = [
  ["You may check your partner’s phone once a month.", 3, 7, 8],
  ["Whoever earns more pays more rent.", 4, 9, 8],
  ["Leaving someone on read for a day counts as a no.", 5, 11, 5],
  ["Flatmates may eat anything without a name on it.", 6, 8, 6],
  ["Never split a first date. Whoever asked pays.", 7, 10, 7],
  ["Arriving late means you order last and pay first.", 8, 12, 3],
  ["You must like your best friend’s posts.", 9, 3, 11],
  ["Nobody may film at a concert.", 10, 9, 10],
  ["One flatmate’s partner may stay three nights a week, no more.", 11, 8, 4],
  ["You may unfriend anyone who still owes you money.", 12, 6, 2],
  ["Adding garlic without asking is never wrong.", 13, 2, 2],
  ["Birthdays last a whole week.", 14, 1, 2],
  ["Calling without texting first is rude.", 15, 1, 0],
  ["You may leave the group chat without saying why.", 16, 0, 0],
];
// [law, writer, reply]
const REPLIES = [
  [0, 9, "Once a month? Mine asks once a minute."],
  [0, 13, "Fine, but then I check your search history."],
  [1, 6, "My flatmate earns more and hides it in a spreadsheet."],
  [2, 12, "I have been a no to my mother since March."],
  [3, 8, "I wrote my name on the whole fridge."],
  [4, 15, "So nobody will ever ask. Good job."],
  [5, 2, "I would go hungry and broke."],
  [6, 11, "I like them all at once, every January."],
  [7, 5, "How else will I never watch it again?"],
  [8, 14, "He has his own shelf now. HIS OWN SHELF."],
  [9, 10, "There go all my friends."],
  [10, 4, "Even in the cake?"],
];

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
    last: { obey: 9, rebel: 14, end: "revolt", rulerUid: uid(2), ruler: NAMES[1], nextUid: uid(RULER), next: NAMES[0], byLaw: true },
  },
  { _id: day(-1), ...ruler, law: "Whoever cooks never washes the dishes.", last: { obey: 13, rebel: 8, ...held } },
  { _id: day(0), ...ruler, law: "You must reply to every text within one hour.", last: { obey: 15, rebel: 9, ...held } },
]);

// 25 votes on today's law: 11 obey, 14 rebel.
await db.collection("g_ballots").insertMany(
  Array.from({ length: 25 }, (_, i) => ({
    _id: `${day(0)}:${uid(i + 2)}`, day: day(0), uid: uid(i + 2), ip: ip(i + 2), slot: 0, side: (i * 11) % 25 < 11 ? "obey" : "rebel", at: at(0.1 + i / 50),
  })),
);

// The less a law has been judged, the newer it is.
await db.collection("g_rivals").insertMany(
  LAWS.map(([text, writer, obey, rebel], i) => ({
    _id: id("a", i + 1), uid: uid(writer), text, at: at(0.2 + i * 0.05), day: day(0), key: text.toLowerCase(), judged: obey + rebel, obey,
  })),
);
await db.collection("g_judgments").insertMany(
  LAWS.flatMap(([, writer, obey, rebel], i) => {
    // Other citizens than its writer, starting from a different one each time.
    const judges = Array.from({ length: N }, (_, k) => ((i * 7 + k) % N) + 1).filter((n) => n !== writer).slice(0, obey + rebel);
    return judges.map((n, k) => ({
      _id: `${id("a", i + 1)}:${uid(n)}`, lawId: id("a", i + 1), uid: uid(n), ip: ip(n), slot: 0, side: k < obey ? "obey" : "rebel", at: at(0.86 + k / 250),
    }));
  }),
);
await db.collection("g_replies").insertMany(
  REPLIES.map(([law, writer, text], i) => ({ _id: id("b", i + 1), lawId: id("a", law + 1), uid: uid(writer), text, at: at(0.94 + i / 250) })),
);
await client.close();
console.log(`Seeded memeostan_dev: ${NAMES[0]} rules, 25 votes, ${LAWS.length} laws, ${REPLIES.length} replies.`);

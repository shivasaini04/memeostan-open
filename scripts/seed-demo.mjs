// Resets the local demo and fills it with a day in full swing.
//   node scripts/seed-demo.mjs
// Works only on the database memeostan_dev of a MongoDB on this machine.

import { createHash } from "node:crypto";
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
const DEFENCE = "If you can post a story, you can reply."; // what all rebels have to beat
// Voters are 2 to 26: these 11 obey, the other 14 rebel.
const obeys = (n) => n % 2 === 0 && n <= 22;

// [law, side of the writers, [writer, how funny it is to the judges, comeback]]
const COMEBACKS = [
  [LAW, "rebel", [
    [3, 5, "My story disappears after 24 hours. Your texts never do."],
    [5, 9, "You sent “?” four times. That is not a text, that is a siege."],
    [7, 4, "The story was for everyone. Your text was about your knee."],
    [9, 2, "I also fed the cat today. Nobody got a letter."],
    [11, 6, "I posted it so that you know I am alive. Question answered."],
    [13, 3, "The story was filmed by my sister. I was asleep in it."],
    [15, 1, "Billboards do not answer either."],
  ]],
  [LAW, "obey", [
    [4, 6, "One of them is me. I am in your bathroom. There is no paper."],
    [6, 3, "213 now. I unsent the one about the fire."],
    [8, 4, "That is not freedom. That is a missing person."],
    [10, 1, "Your dentist sent 40 of them. From his new boat."],
  ]],
  // Two for each side law of 17 and of 18 December. On other days those have the jester only.
  ["Posting a photo needs a yes from everyone in it.", "obey", [
    [4, 3, "Good. By 2040 my teeth will be paid off."],
    [17, 5, "It was my wedding. You cropped me out for your chin."],
  ]],
  ["Coffee with more than one sugar is dessert.", "obey", [
    [6, 2, "Then quit the job, not the coffee."],
    [3, 5, "With five sugars it tastes like being six. Call your mother."],
  ]],
  ["You may look up a date online before you meet.", "rebel", [
    [5, 5, "You brought a folder. It had tabs."],
    [8, 3, "You opened with “sorry about your 2014”."],
  ]],
  ["Standing up before the plane doors open is a crime.", "rebel", [
    [7, 6, "The man next to me had taken off his socks."],
    [10, 2, "Same reason you clapped. I had paid for it."],
  ]],
  ["Friends must help you move house. Pizza is enough payment.", "rebel", [
    [9, 4, "One pizza. Nine people. And a fish tank, with fish."],
    [11, 4, "The cheese was the only thing that was not heavy."],
  ]],
  ["Tea goes in before the milk. Always.", "rebel", [
    [17, 4, "The wolves let me finish my tea in peace."],
    [4, 5, "You microwave yours. Even the wolves talk about it."],
  ]],
  ["You may cancel plans because you do not feel like it.", "obey", [
    [3, 3, "Send the cat to the party. He clearly has the time."],
    [6, 5, "You cooked the fish from last time. The cat and I both know."],
  ]],
  ["Double texting is perfectly fine.", "rebel", [
    [5, 5, "The film was “?”. I want my money back."],
    [8, 2, "Nobody stayed until the end. Not even you."],
  ]],
  ["Shared fridges need a name on every item.", "rebel", [
    [7, 4, "You labelled it in 2022. Since then it writes back."],
    [10, 4, "It moved by itself. We thought it was moving out."],
  ]],
  ["Dates should be coffee first, never dinner.", "obey", [
    [9, 3, "Good shoes. You can run when I bring up my podcast."],
    [11, 5, "My last dinner date had three starters and a cry. Coffee."],
  ]],
];

process.removeAllListeners("warning"); // Node says that it reads a .ts file
const { MAIN_LAWS, SIDE_LAWS } = await import("../src/lib/game/palace.ts");
const start = ((midnight / DAY) % Math.ceil(SIDE_LAWS.length / 5)) * 5;
const todays = [LAW, ...SIDE_LAWS.slice(start, start + 5).map(([law]) => law)];
/** What the writers of this side have to beat. */
function lineFor(law, side) {
  if (law === LAW && side === "rebel") return { line: DEFENCE, lineUid: uid(RULER) };
  const entry = [...MAIN_LAWS, ...SIDE_LAWS].find(([text]) => text === law);
  if (!entry) throw new Error(`No such law: ${law}`);
  return { line: side === "rebel" ? entry[1] : entry[3], lineUid: null };
}

// Always the same luck, so that every reseeded demo looks alike.
let luck = 7;
const random = () => {
  luck = (luck * 48271) % 2147483647;
  return luck / 2147483647;
};

const groups = COMEBACKS.map(([law, side, all]) => ({ law, side, ...lineFor(law, side), all })).filter(({ law }) => todays.includes(law));
const comebacks = [];
const duels = [];
const picks = [];
for (const { all, ...about } of groups) {
  const docs = all.map(([who, fun, text]) => ({
    fun,
    doc: {
      _id: createHash("sha256").update(`seed:${day(0)}:${text}`).digest("hex").slice(0, 24), day: day(0), ...about, uid: uid(who), text,
      at: at(0.3 + comebacks.length / 100 + who / 100), won: 0, lost: 0, jesterWon: 0, jesterLost: 0, n: 0, helped: 3,
    },
  }));
  comebacks.push(...docs.map((x) => x.doc));
  docs.forEach((x, i) => docs.slice(i + 1).forEach((y) => {
    const [a, b] = x.doc._id < y.doc._id ? [x, y] : [y, x];
    const duel = { _id: `${a.doc._id}-${b.doc._id}`, day: day(0), judged: 0, forA: 0 };
    const times = docs.length > 2 ? 2 + Math.floor(random() * 3) : 7;
    const first = Math.floor(random() * N);
    const judges = Array.from({ length: N }, (_, k) => ((first + k * 5) % N) + 1).filter((n) => ![a.doc.uid, b.doc.uid].includes(uid(n))).slice(0, times);
    for (const n of judges) {
      const pick = random() < a.fun / (a.fun + b.fun) ? "a" : "b";
      const [winner, loser] = pick === "a" ? [a.doc, b.doc] : [b.doc, a.doc];
      winner.won++;
      loser.lost++;
      winner.n++;
      loser.n++;
      duel.judged++;
      if (pick === "a") duel.forA++;
      picks.push({ _id: `${duel._id}:${uid(n)}`, duel: duel._id, uid: uid(n), ip: ip(n), slot: 0, pick, winner: winner._id, loser: loser._id, at: at(0.7 + random() / 4) });
    }
    duels.push(duel);
  }));
}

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
    last: { obey: 9, rebel: 14, end: "revolt", rulerUid: uid(2), ruler: NAMES[1], nextUid: uid(RULER), next: NAMES[0], funniest: true },
  },
  { _id: day(-1), ...ruler, law: "Whoever cooks never washes the dishes.", last: { obey: 13, rebel: 8, ...held } },
  { _id: day(0), ...ruler, law: LAW, defence: DEFENCE, last: { obey: 15, rebel: 9, ...held } },
]);

// 25 votes on today's law: 11 obey, 14 rebel.
await db.collection("g_ballots").insertMany(
  Array.from({ length: 25 }, (_, i) => ({
    _id: `${day(0)}:${uid(i + 2)}`, day: day(0), uid: uid(i + 2), ip: ip(i + 2), slot: 0, side: obeys(i + 2) ? "obey" : "rebel", at: at(0.1 + i / 50),
  })),
);

await db.collection("g_comebacks").insertMany(comebacks);
await db.collection("g_duels").insertMany(duels);
await db.collection("g_picks").insertMany(picks);
await client.close();
console.log(`Seeded memeostan_dev: ${NAMES[0]} rules, 25 votes, ${comebacks.length} comebacks by ${new Set(comebacks.map((c) => c.uid)).size} citizens, ${picks.length} verdicts.`);

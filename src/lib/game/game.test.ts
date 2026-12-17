// Runs against a real MongoDB, only ever the memeostan_test database.
import { Binary } from "mongodb";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as judgeRoute } from "../../app/api/game/judge/route";
import { GET as gameRoute } from "../../app/api/game/route";
import { POST as voteRoute } from "../../app/api/game/vote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { shareDuel, shareToday } from "../../components/game/client";
import { connectToDatabase } from "../mongodb";
import { comeback, crown, deleteMeme, recordShare, vote, writeLaw } from "./actions";
import { PER_NETWORK } from "./cast";
import { getDuel, isJudged, nextDuels } from "./comebacks";
import { FACES } from "./faces";
import { news } from "./feed";
import { answer, ask, end, live, say } from "./fights";
import { judge, nextCards, react } from "./judging";
import { COMEBACK_MAX, palaceLaw, parseLaw } from "./laws";
import { lawsOf, lineOf } from "./lines";
import { getMeme } from "./memes";
import { ANY_OBEY, ANY_REBEL, MAIN_LAWS, SIDE_LAWS, TO_ANYTHING } from "./palace";
import { changeMe, recordOf, rename } from "./players";
import { hide, listRecent, listReported, remove, report, restore } from "./reports";
import { funniest, funny, ouch, ownRuling, percent, ruling } from "./score";
import { forget, setKeeping } from "./shared";
import { nextTitle } from "./standings";
import { dailyStats } from "./stats";
import { getState } from "./store";
import { today } from "./throne";
import { DAY_MS, dayOf, setClock } from "./time";
import type { DuelView, Seat, Side } from "./types";
import { hasContact, hasSlur, isAbusive } from "./words";

process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/memeostan_test";

const MONDAY = Date.parse("2027-01-04T00:00:00Z");
const WEEK = 7 * DAY_MS;
let t = MONDAY;

async function testDb() {
  const { db, client } = await connectToDatabase();
  if (db.databaseName !== "memeostan_test") throw new Error("refusing to touch " + db.databaseName);
  return { db, client };
}

beforeEach(async () => {
  const { db } = await testDb();
  for (const c of await db.collections()) await c.deleteMany({});
  t = MONDAY + 3_600_000;
  setClock(() => t);
  setKeeping(false);
  for (const name of ["MIN_VOTES", "SILENCE_SECONDS", "ASK_SECONDS", "LIVE_SECONDS"]) delete process.env[`MEMEOSTAN_${name}`];
});
afterAll(async () => {
  setClock();
  const { db, client } = await testDb();
  await db.dropDatabase();
  await client.close();
});

const uid = (n: number) => n.toString(16).padStart(32, "0");
const cast = (who: number, side: Side, ip = `vip${who}`) => vote(uid(who), ip, side);
const nameOf = async (who: number) => (await getState(uid(who))).me!.name;
const ruler = async () => (await getState(null)).ruler;
const isRuler = async (who: number) => !!(await getState(uid(who))).me?.isRuler;
const day = () => dayOf(t);

const me = async (who: number) => (await getState(uid(who))).me!;
/** Votes if they have not, and writes a comeback; its id. */
async function wrote(who: number, side: Side = "rebel", text = `Comeback of ${who}.`, law = "law") {
  await cast(who, side).catch(() => {});
  return (await comeback(uid(who), `wip${who}`, law, side, text)).state.laws.find((l) => l.id === law)!.mine!.id;
}
const mine = async (who: number) => (await getState(uid(who))).laws[0].mine!;
const pair = (x: string, y: string) => (x < y ? `${x}-${y}` : `${y}-${x}`);
let stranger = 1000;
/** So many fresh strangers find x funnier than y. */
async function beats(x: string, y: string, times = 1) {
  for (let i = 0; i < times; i++) {
    const n = ++stranger;
    await judge(uid(n), `jip${n}`, pair(x, y), x < y ? "a" : "b");
  }
}
const stored = async (name: string, filter = {}) => (await testDb()).db.collection(name).find(filter).toArray();
/** The jester's comebacks by this side on today's law. */
const jesters = async (side: Side) => (await stored("g_comebacks", { day: day(), uid: null, side, law: (await getState(null)).law.text })).map((c) => String(c._id)).sort();

/** Their screens are on. */
const online = async (...who: number[]) => {
  for (const n of who) await news(uid(n), t);
};
const offer = async (who: number) => {
  const { live: l } = await news(uid(who), t);
  return l?.kind === "offer" ? l.to : "nobody";
};
/** Two citizens who are here and agree to argue; `a` begins. */
async function open(a: number, b: number, side: Side = "rebel") {
  await cast(a, side).catch(() => {});
  await cast(b, side === "obey" ? "rebel" : "obey").catch(() => {});
  t += 16_000; // whoever was here before has gone
  await online(a, b);
  const { id } = await ask(uid(a), `a${a}`, await offer(a));
  return answer(uid(b), id, true);
}
const line = (who: number, id: string, text = `Line of ${who}.`) => say(uid(who), id, text);
async function finished(a: number, b: number) {
  const { id } = await open(a, b);
  for (const who of [a, b, a, b, a, b]) await line(who, id);
  return id;
}
const clear = async () => {
  const { db } = await testDb();
  for (const c of await db.collections()) await c.deleteMany({});
};

/** Player 1 rules under their own law, with votes from players 2, 3, … */
async function reignOf1(...sides: Side[]) {
  await crown(uid(1));
  await writeLaw(uid(1), "Naps are mandatory.");
  t += DAY_MS;
  for (const [i, side] of sides.entries()) await cast(i + 2, side);
}

describe("laws", () => {
  it("accepts one line of 3 to 120 characters", () => {
    for (const bad of ["ab", "  a ", "x".repeat(121), "two\nlines", "\u200b\u200b\u200b", { $ne: "" }, 5]) {
      expect(parseLaw(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(parseLaw("  Praise   the goat. ")).toBe("Praise the goat.");
    expect(parseLaw("x".repeat(120))).toHaveLength(120);
  });

  it("has a palace list that is valid, clean and changes daily", () => {
    const laws = [...MAIN_LAWS, ...SIDE_LAWS];
    expect(laws.length).toBeGreaterThanOrEqual(80);
    expect(new Set(laws.map(([law]) => law)).size).toBe(laws.length);
    for (const [law] of laws) {
      expect(parseLaw(law), law).toBe(law);
      expect(isAbusive(law), law).toBe(false);
    }
    expect(palaceLaw("2027-01-04")).toBe(palaceLaw("2027-01-04"));
    expect(palaceLaw("2027-01-04")).not.toBe(palaceLaw("2027-01-05"));
  });

  it("has a line for both sides of each, and 2 or 3 comebacks of the jester to every line", () => {
    const said = [...MAIN_LAWS, ...SIDE_LAWS].flatMap(([, obey, toObey, rebel, toRebel]) => [[obey, toObey], [rebel, toRebel]] as [string, string[]][]);
    const all = [...said, ...ANY_OBEY, ...ANY_REBEL];
    for (const [, jester] of all) expect([2, 3]).toContain(jester.length);
    const texts = [...all.flatMap(([text, jester]) => [text, ...jester]), ...TO_ANYTHING];
    expect(new Set(texts).size).toBe(texts.length);
    for (const text of texts) {
      expect([...text].length, text).toBeLessThanOrEqual(COMEBACK_MAX);
      expect(isAbusive(text) || hasContact(text), text).toBe(false);
      expect(text).not.toMatch(/\bobe(y|di)/i);
    }
  });

  it("brings five side laws a day, each with both lines", async () => {
    const days = new Set<string>();
    for (let i = 0; i < SIDE_LAWS.length / 5; i++) {
      const { laws } = await getState(null);
      expect(laws.map((l) => l.id)).toEqual(["law", ...laws.slice(1).map((l) => l.id)]);
      expect(laws).toHaveLength(6);
      for (const l of laws) expect(l).toMatchObject({ lines: { obey: { by: null }, rebel: { by: null } }, mine: null });
      laws.slice(1).forEach((l) => days.add(l.law));
      t += DAY_MS;
    }
    expect(days.size).toBe(SIDE_LAWS.length);
  });

  it("takes the ruler's defence as the line for rebels, else the palace writes it", async () => {
    await crown(uid(1));
    for (const bad of ["x".repeat(101), "such a f4ggot", "see evil.com"]) {
      await expect(writeLaw(uid(1), "Naps are mandatory.", bad)).rejects.toMatchObject({ status: 400 });
    }
    await writeLaw(uid(1), "Naps are mandatory.", "You yawned at your own wedding.");
    t += DAY_MS;
    const { name, face } = await me(1);
    const [law] = (await getState(null)).laws;
    expect(law.lines.obey).toEqual({ text: "You yawned at your own wedding.", by: { name, face } });
    expect(law.lines.rebel.by).toBeNull();
    await nextDuels(uid(9), [], 1); // the jester comes with the first judge
    expect(await jesters("rebel")).toHaveLength(3);

    await writeLaw(uid(1), "Sleep is mandatory.");
    t += DAY_MS;
    expect((await getState(null)).laws[0]).toMatchObject({ law: "Sleep is mandatory.", lines: { obey: { by: null } } });
    const d = await today();
    expect(ANY_OBEY.map(([text]) => text)).toContain(lineOf(d, lawsOf(d)[0], "obey").text);
  });

  it("lets only the ruler write tomorrow's, once, and shows it to nobody else", async () => {
    await expect(writeLaw(uid(1), "Praise me.")).rejects.toMatchObject({ status: 403 });
    await crown(uid(1));
    const before = (await getState(null)).law;
    const results = await Promise.allSettled([writeLaw(uid(1), "Praise me."), writeLaw(uid(1), "Praise me more.")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const state = await getState(uid(1));
    expect(state.law).toEqual(before);
    expect(state.nextLaw).toMatch(/^Praise me/);
    await cast(2, "obey");
    expect((await getState(uid(2))).nextLaw).toBeNull();
    t += DAY_MS;
    expect((await getState(null)).law).toEqual({ day: day(), text: state.nextLaw, by: state.me!.name, face: state.me!.face, mine: false });
  });
});

describe("voting", () => {
  it("is one final vote per player per day, also when tapped twice at once", async () => {
    const both = await Promise.allSettled([cast(1, "obey"), cast(1, "rebel"), cast(1, "rebel", "elsewhere")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(cast(1, "rebel", "third")).rejects.toMatchObject({ status: 409 });
    expect(await (await testDb()).db.collection("g_ballots").countDocuments()).toBe(1);
    for (const bad of [undefined, "loyal", { $ne: "" }]) {
      await expect(vote(uid(2), "a", bad)).rejects.toMatchObject({ status: 400 });
    }
    t += DAY_MS;
    expect((await getState(uid(1))).me!.vote).toBeNull();
    await cast(1, "rebel");
  });

  it("allows 200 votes a day per network, for a whole café voting at once too", async () => {
    const { db } = await testDb();
    await db.collection("g_ballots").insertMany(Array.from({ length: PER_NETWORK - 30 }, (_, i) => ({ day: day(), ip: "wifi", slot: i, side: "obey", uid: `x${i}` })));
    const rush = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => cast(i + 1, "obey", "wifi")));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    const voted = rush.findIndex((r) => r.status === "fulfilled") + 1;
    const refused = rush.findIndex((r) => r.status === "rejected") + 1;
    await expect(cast(voted, "obey", "wifi")).rejects.toMatchObject({ status: 409 });
    await expect(cast(refused, "obey", "wifi")).rejects.toMatchObject({ status: 429, message: expect.stringContaining("mobile data") });
    await cast(refused, "obey", "other");
    t += DAY_MS;
    await cast(99, "obey", "wifi");
  });

  it("is not for the ruler under their own law, only under a palace law", async () => {
    await crown(uid(1));
    await cast(1, "rebel");
    await writeLaw(uid(1), "Naps are mandatory.");
    t += DAY_MS;
    await expect(cast(1, "obey")).rejects.toMatchObject({ status: 403 });
    expect((await getState(uid(1))).split).toEqual({ obey: 0, rebel: 0, total: null });
  });

  it("hides the split until you vote, and the total below 20", async () => {
    await reignOf1("rebel", "rebel", "obey");
    expect((await getState(null)).split).toBeNull();
    expect((await getState(null)).first).toBe(false);
    await changeMe(uid(9), "x", { newName: true }); // a known citizen who has not voted
    const fresh = await getState(uid(9));
    expect(fresh.me!.vote).toBeNull();
    expect(fresh.split).toBeNull();
    expect(JSON.stringify(fresh)).not.toContain("67");
    expect((await getState(uid(2))).split).toEqual({ obey: 33, rebel: 67, total: null });
    expect((await getState(uid(2))).first).toBe(false);
    expect((await getState(uid(1))).split).toEqual({ obey: 33, rebel: 67, total: null });
    for (let n = 10; n < 26; n++) await cast(n, "obey");
    expect((await getState(uid(2))).split!.total).toBeNull();
    expect((await cast(26, "obey")).state.split).toEqual({ obey: 90, rebel: 10, total: 20 });
  });

  it("rounds without hiding the winner", () => {
    expect(percent({ obey: 1000, rebel: 1001 })).toEqual({ obey: 49, rebel: 51 });
    expect(percent({ obey: 1001, rebel: 1000 })).toEqual({ obey: 51, rebel: 49 });
    expect(percent({ obey: 999, rebel: 1 })).toEqual({ obey: 99, rebel: 1 });
    expect(percent({ obey: 5, rebel: 5 })).toEqual({ obey: 50, rebel: 50 });
    expect(percent({ obey: 0, rebel: 3 })).toEqual({ obey: 0, rebel: 100 });
  });
});

describe("day end", () => {
  it("topples the ruler when rebels win; without a ranked comeback it draws from all voters, both sides", async () => {
    const winners = new Set<Side>();
    for (let round = 0; round < 25 && winners.size < 2; round++) {
      await clear();
      await reignOf1("rebel", "rebel", "rebel", "obey", "obey");
      const king = await nameOf(1);
      expect(await ruler()).toMatchObject({ name: king, day: 2, atStake: true });
      t += DAY_MS;
      const state = await getState(null);
      expect(state.ruler).toMatchObject({ day: 1, atStake: false, mustWrite: true });
      expect(state.law).toEqual({ day: day(), text: palaceLaw(day()), by: null, face: null, mine: false });
      expect(await isRuler(1)).toBe(false);
      const who = (await Promise.all([2, 3, 4, 5, 6].map(isRuler))).indexOf(true) + 2;
      expect(who).toBeGreaterThanOrEqual(2);
      winners.add(who <= 4 ? "rebel" : "obey");
      const heir = await nameOf(who);
      expect((await getState(uid(1))).yesterday).toBe(`60% rebelled. You have fallen. ${heir} rules now.`);
      expect((await getState(uid(who))).yesterday).toBe(`60% rebelled. ${king} has fallen. You were drawn from the voters, so you rule now.`);
      expect(state.yesterday).toBeNull();
      expect(state.history[0]).toBe(`Rebels threw out ${king} with 60%. ${heir} was drawn from the voters.`);
    }
    // 25 draws that all land on one side: less than 1 in 300,000.
    expect(winners).toEqual(new Set(["rebel", "obey"]));
  });

  it("keeps the ruler when they win, on a tie, and on too few votes", async () => {
    const cases: [Side[], string][] = [
      [["obey", "obey", "rebel"], "33% rebelled. K stays on the throne."],
      [["obey", "obey", "rebel", "rebel"], "50% rebelled. K stays on the throne."],
      [["rebel", "rebel"], "100% rebelled. Too few votes to count, so K stays."],
      [[], "Nobody voted. K stays on the throne."],
    ];
    for (const [sides, text] of cases) {
      await clear();
      await changeMe(uid(9), "x", { newName: true }); // someone who has been here before
      await reignOf1(...sides);
      await writeLaw(uid(1), "Naps are still mandatory.");
      t += DAY_MS;
      const state = await getState(uid(9));
      expect(state.ruler).toMatchObject({ name: await nameOf(1), day: 3, atStake: true });
      expect(state.law.text).toBe("Naps are still mandatory.");
      expect(state.yesterday).toBe(text.replace("K", await nameOf(1)));
    }
  });

  it("takes the minimum from the environment", async () => {
    process.env.MEMEOSTAN_MIN_VOTES = "1";
    await reignOf1("rebel");
    await writeLaw(uid(1), "Unused.");
    t += DAY_MS;
    expect(await isRuler(2)).toBe(true);
    expect((await getState(null)).law.by).toBeNull(); // the fallen ruler's law fell too
  });

  it("puts a ruler to sleep after a full day without a law, not on the day they were crowned", async () => {
    await crown(uid(1));
    await cast(1, "obey");
    await cast(2, "obey");
    t += DAY_MS;
    expect(await isRuler(1)).toBe(true);
    expect(await ruler()).toMatchObject({ day: 2, atStake: false, mustWrite: true });
    await cast(1, "rebel"); // votes, but can never draw their own throne
    await cast(3, "obey");
    t += DAY_MS;
    expect(await isRuler(3)).toBe(true);
    expect((await getState(uid(1))).yesterday).toBe(`50% rebelled. You fell asleep: no new law, no throne. ${await nameOf(3)} rules now.`);
  });

  it("gives a drawn ruler their first day, and takes the throne if they write nothing", async () => {
    await cast(2, "obey");
    t += DAY_MS;
    expect(await ruler()).toMatchObject({ day: 1, atStake: false, mustWrite: true });
    expect((await getState(uid(2))).yesterday).toBe("0% rebelled. You were drawn from the voters, so you rule now.");
    t += DAY_MS; // nobody voted either
    expect(await ruler()).toBeNull();
    expect((await getState(null)).history[0]).toContain("fell asleep and wrote no law. Nobody had voted");
  });

  it("fills an empty throne from that day's voters, and leaves it empty without any", async () => {
    expect(await ruler()).toBeNull();
    t += DAY_MS;
    expect(await ruler()).toBeNull();
    await cast(4, "rebel");
    t += DAY_MS;
    expect(await isRuler(4)).toBe(true);
  });

  it("draws once when many requests settle the day together", async () => {
    await reignOf1("rebel", "rebel", "rebel", "obey", "obey", "rebel");
    t += DAY_MS;
    const states = await Promise.all(Array.from({ length: 20 }, () => getState(null)));
    expect(new Set(states.map((s) => s.ruler!.name)).size).toBe(1);
    const { db } = await testDb();
    expect(await db.collection("g_throne").countDocuments()).toBe(3);
    expect((await Promise.all([2, 3, 4, 5, 6, 7].map(isRuler))).filter(Boolean)).toHaveLength(1);
  });

  it("settles several days without visitors one by one", async () => {
    await reignOf1("obey", "obey", "rebel");
    await writeLaw(uid(1), "Naps are still mandatory.");
    t += 6 * DAY_MS;
    const states = await Promise.all(Array.from({ length: 10 }, () => getState(uid(2))));
    // Survived, ruled a day nobody came, wrote nothing, fell asleep; nobody to pick.
    for (const s of states) {
      expect(s.ruler).toBeNull();
      expect(s.law).toEqual({ day: day(), text: palaceLaw(day()), by: null, face: null, mine: false });
      expect(s.yesterday).toBeNull();
      expect(s.history[0]).toContain("fell asleep");
    }
    await cast(5, "obey");
    t += DAY_MS;
    expect(await isRuler(5)).toBe(true);
  });

  it("lets an admin crown a player during the day, keeping the law and votes", async () => {
    await reignOf1("rebel", "rebel", "rebel");
    await writeLaw(uid(1), "Unused.");
    await crown(uid(9));
    const state = await getState(uid(9));
    expect(state.law.text).toBe("Naps are mandatory.");
    expect(state.ruler).toMatchObject({ day: 1, atStake: false, mustWrite: false });
    expect(state.me).toMatchObject({ isRuler: true });
    expect(state.law.mine).toBe(false);
    expect(state.nextLaw).toBeNull();
    await writeLaw(uid(9), "Replaces the old one.");
    t += DAY_MS;
    expect(await isRuler(9)).toBe(true);
    expect((await getState(null)).law.text).toBe("Replaces the old one.");
  });
});

describe("data from before daily votes", () => {
  const week = MONDAY;
  const oldReign = (seqNo: number, who: number | null, w = week) => ({
    _id: `${w}:${seqNo}`, week: w, seq: seqNo, rulerUid: who && uid(who), rulerName: who ? `Old Ruler ${who}` : "",
    startedAt: w + 1000, endsAt: w + WEEK, flagMemeId: null, via: "founding",
  });
  const insert = async (name: string, ...docs: object[]) => void (await (await testDb()).db.collection(name).insertMany(docs));

  it("keeps the ruler, who cannot fall asleep before a full day", async () => {
    await insert("g_reigns", oldReign(0, null), oldReign(1, 1));
    await insert("g_players", { _id: uid(1), name: "Old Ruler 1", createdAt: week, streak: 3, lastPostDay: "2027-01-04" });
    t = MONDAY + 3 * DAY_MS + 5 * 3_600_000;
    const states = await Promise.all(Array.from({ length: 8 }, () => getState(uid(1))));
    for (const s of states) {
      expect(s.ruler).toMatchObject({ name: "Old Ruler 1", day: 4, atStake: false, mustWrite: false });
      expect(s.law).toEqual({ day: day(), text: palaceLaw(day()), by: null, face: null, mine: false });
      expect(s.me!.isRuler).toBe(true);
    }
    for (const n of [2, 3, 4]) await cast(n, "rebel");
    t += DAY_MS; // also when that crosses into a new week
    expect(await ruler()).toMatchObject({ name: "Old Ruler 1", day: 5, mustWrite: true });
    await cast(5, "obey");
    t += DAY_MS;
    expect(await isRuler(5)).toBe(true);
  });

  it("keeps a ruler across the weekly election they used to face", async () => {
    await insert("g_reigns", oldReign(0, 1));
    t = MONDAY + WEEK + 3_600_000;
    expect(await ruler()).toMatchObject({ name: "Old Ruler 1", day: 8 });
  });

  it("keeps laws already written, and puts today's to the vote", async () => {
    await insert("g_reigns", oldReign(0, 7), oldReign(1, 1));
    const own = { by: "Old Ruler 1", reignId: `${week}:1`, at: week };
    await insert("g_laws", { _id: "2027-01-04", text: "Old law.", ...own }, { _id: "2027-01-05", text: "Next old law.", ...own });
    const state = await getState(uid(1));
    expect(state.law).toMatchObject({ day: "2027-01-04", text: "Old law.", by: "Old Ruler 1", mine: true });
    expect(state.ruler!.atStake).toBe(true);
    expect(state.nextLaw).toBe("Next old law.");
    await expect(cast(1, "obey")).rejects.toMatchObject({ status: 403 });
    await expect(writeLaw(uid(1), "Another.")).rejects.toMatchObject({ status: 409 });
    t += DAY_MS;
    expect((await getState(null)).law.text).toBe("Next old law.");
  });

  it("does not put a ruler at stake for an earlier ruler's law", async () => {
    await insert("g_reigns", oldReign(0, 7), oldReign(1, 1));
    await insert("g_laws", { _id: "2027-01-04", text: "Law of 7.", by: "Old Ruler 7", reignId: `${week}:0` });
    expect((await getState(null)).ruler!.atStake).toBe(false);
    await expect(cast(7, "obey")).rejects.toMatchObject({ status: 403 });
  });

  it("starts with an empty throne if nobody ruled, ignoring the oldest laws", async () => {
    await insert("g_reigns", oldReign(0, null));
    await insert("g_laws", { _id: "2027-01-04", kind: "require_word", value: "potato", by: "X", reignId: "x" });
    const state = await getState(null);
    expect(state.ruler).toBeNull();
    expect(state.law.text).toBe(palaceLaw("2027-01-04"));
  });

  it("still opens old memes and their pictures, and an admin can delete them", async () => {
    const id = "a".repeat(24);
    const png = Buffer.from("89504e470d0a1a0a0000", "hex");
    await insert("g_memes", {
      _id: id, uid: uid(3), author: "Old Goat 11", caption: "hi", captionKey: "hi", week, createdAt: t - 1000, upvotes: 1, crownVotes: 1,
      verdict: "GUILTY", law: 'Every meme must mention "potato".', lawKind: "require_word", reignId: `${week}:1`, hasImage: true, point: true,
    });
    await insert("g_images", { _id: id, data: new Binary(png), type: "image/png" });
    await insert("g_votes", { memeId: id, uid: uid(4), ip: "q", createdAt: t });
    expect(await getMeme(id)).toMatchObject({ side: "rebel", author: "Old Goat 11", law: 'Every meme must mention "potato".' });
    const res = await imageRoute(new Request("http://x"), { params: Promise.resolve({ id }) });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(png);
    await deleteMeme(id);
    expect(await getMeme(id)).toBeNull();
    expect(await (await testDb()).db.collection("g_votes").countDocuments()).toBe(0);
  });

  it("gives an old player a face and keeps their name", async () => {
    await insert("g_players", { _id: uid(1), name: "Old Goat 11", createdAt: week - DAY_MS, streak: 3, lastPostDay: "2027-01-03" });
    const { me } = await getState(uid(1));
    expect(me!.name).toBe("Old Goat 11");
    expect(FACES).toContain(me!.face);
    await cast(1, "obey");
    expect((await getState(uid(1))).me).toMatchObject({ name: "Old Goat 11", face: me!.face });
  });
});

describe("abuse", () => {
  it("catches slurs and their disguises, not innocent words", () => {
    for (const s of ["nigger", "N1GG3R", "n i g g e r", "n.i.g.g.e.r", "niggggger", "n\u200bigger", "fággot", "f@ggots", "p4ki", "you retard!"]) {
      expect(hasSlur(s), s).toBe(true);
    }
    for (const s of ["Niger", "snigger", "pakki baat", "Pakistan", "a chink of light", "fire retardant", "spices", "raccoon", "Scunthorpe", "chhod do", "cocktail class", "1 2 3", "holy shit"]) {
      expect(hasSlur(s), s).toBe(false);
    }
    for (const w of ["fuck", "fuuuuck", "chutiya", "bhenchod", "randi"]) expect(isAbusive(w), w).toBe(true);
  });

  it("finds ways to reach someone, not ordinary talk", () => {
    for (const x of ["see https://a.b", "www.x", "go to evil.com", "evil . com evil.com/x", "me@home.in", "@sneaky_goat", "＠sneaky", "call 98765 43210", "+91-98765-43210", "९८७६५४३२१०", "insta: goat", "goat dot com"]) {
      expect(hasContact(x), x).toBe(true);
    }
    for (const x of ["I obey.In silence", "3.5 hours, 24 replies", "me@3am", "10.30 to 11.30", "Sure...no", "50% of 2000 people", "my snap decision", "e.g. naps", "2027-01"]) {
      expect(hasContact(x), x).toBe(false);
    }
  });

  it("refuses all of it in laws, and slurs and contacts in lines", async () => {
    await cast(4, "obey");
    for (const text of ["such a f4ggot", "write me@home.in", "@goat knows"]) {
      await expect(wrote(4, "obey", text)).rejects.toMatchObject({ status: 400 });
    }
    await wrote(4, "obey", "Damn right, holy shit.");
    await crown(uid(1));
    for (const text of ["Everyone is a chutiya.", "Say n i g g e r today.", "Fuck the goat.", "Follow @goat."]) {
      await expect(writeLaw(uid(1), text)).rejects.toMatchObject({ status: 400 });
    }
    await writeLaw(uid(1), "Bring a pakki excuse.");
  });
});

describe("comebacks", () => {
  it("need a vote first, take the side of the vote, and are one per law", async () => {
    const put = (who: number, law: unknown, side: unknown, text: unknown = "Ha.") => comeback(uid(who), "a", law, side, text);
    await expect(put(1, "law", "obey")).rejects.toMatchObject({ status: 403 });
    await cast(1, "obey");
    for (const bad of ["", "  ", "x".repeat(101), { $ne: "" }]) await expect(put(1, "law", "obey", bad)).rejects.toMatchObject({ status: 400 });
    for (const bad of ["nope", undefined, { $ne: "" }]) await expect(put(1, bad, "obey")).rejects.toMatchObject({ status: 404 });
    const both = await Promise.allSettled([put(1, "law", "rebel", "One."), put(1, "law", "rebel", "Two.")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await mine(1)).toMatchObject({ side: "obey", wins: 0, losses: 0, helped: 0 });
    const side = (await getState(uid(1))).laws[1].id;
    await expect(put(1, side, "maybe")).rejects.toMatchObject({ status: 400 });
    await put(1, side, "rebel");
    expect((await getState(uid(1))).laws[1].mine).toMatchObject({ side: "rebel", text: "Ha." });
    t += DAY_MS;
    expect((await getState(uid(1))).laws.every((l) => !l.mine)).toBe(true);
    await expect(put(1, "law", "obey")).rejects.toMatchObject({ status: 403 }); // a new day, a new vote
  });

  it("let a ruler answer the rebels under their own law", async () => {
    await reignOf1("rebel");
    await comeback(uid(1), "a", "law", "rebel", "I know where you nap.");
    expect(await mine(1)).toMatchObject({ side: "obey" });
  });
});

describe("duels", () => {
  it("show two comebacks to one line, without names until you pick", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    const before = (await getDuel(pair(x, y), uid(9)))!;
    expect(before).toMatchObject({ law: palaceLaw(day()), side: "rebel", mine: null, pick: null, score: null, a: { told: null }, b: { told: null } });
    for (const secret of [await nameOf(1), await nameOf(2), uid(1), "jester"]) expect(JSON.stringify(before)).not.toContain(secret);

    const after = (await judge(uid(9), "a", pair(x, y), "a")) as DuelView;
    const first = x < y ? 1 : 2;
    expect(after).toMatchObject({ pick: "a", score: { judged: 1, forA: 1 }, a: { told: { wins: 1, losses: 0, who: { name: await nameOf(first), title: "Citizen" } } }, b: { told: { wins: 0, losses: 1 } } });
    await expect(judge(uid(9), "a", pair(x, y), "b")).rejects.toMatchObject({ status: 409 });
    for (const who of [1, 2]) await expect(judge(uid(who), "a", pair(x, y), "a")).rejects.toMatchObject({ status: 403 });
    await expect(judge(uid(8), "a", pair(x, y), "c")).rejects.toMatchObject({ status: 400 });
    expect(await mine(first)).toMatchObject({ wins: 1, losses: 0, duel: expect.stringContaining(x) });
  });

  it("only exist between comebacks to the same line", async () => {
    const x = await wrote(1);
    const y = await wrote(2, "obey");
    const law = (await getState(null)).laws[1].id;
    const z = await wrote(3, "rebel", "Ha.", law);
    for (const id of [pair(x, y), pair(x, z), `${x}-${x}`, `${"f".repeat(24)}-${"e".repeat(24)}`, "nope", { $ne: "" }, null]) {
      expect(await getDuel(id, null)).toBeNull();
      await expect(judge(uid(9), "a", id, "a")).rejects.toMatchObject({ status: 404 });
    }
  });

  it("bring nothing twice while something is new, and then end", async () => {
    for (const n of [1, 2, 3, 4]) await wrote(n);
    const seen = new Set<string>();
    const pairs = new Set<string>();
    const lines: string[] = [];
    let leftOver = false;
    for (;;) {
      const [c] = await nextDuels(uid(1), [], 1);
      if (!c) break;
      expect(pairs.has(c.id)).toBe(false);
      pairs.add(c.id);
      const known = c.id.split("-").filter((x) => seen.has(x)).length;
      expect(known).toBeLessThan(2);
      if (known) leftOver = true;
      else expect(leftOver).toBe(false); // first all pairs that are new on both sides
      expect([c.a.text, c.b.text]).not.toContain("Comeback of 1.");
      c.id.split("-").forEach((x) => seen.add(x));
      lines.push(`${c.law} ${c.side}`);
      if (lines.length < 10) expect(lines.slice(-4, -1)).not.toContain(lines.at(-1));
      await judge(uid(1), "a", c.id, "a");
    }
    // Rebels on the law: 3 others and 2 of the jester. Everywhere else the jester's 3, so one is left over.
    expect(seen.size).toBe(5 + 11 * 3);
    expect(pairs.size).toBe(3 + 11 * 2);
    await wrote(5); // news for someone who had seen everything
    const more = await nextDuels(uid(1), [], 6);
    expect(more).toHaveLength(1);
    expect([more[0].a.text, more[0].b.text]).toContain("Comeback of 5.");
  });

  it("work for a visitor alone in an empty country, with a new law on every card", async () => {
    const cards = await nextDuels(uid(1), [], 8);
    expect(cards).toHaveLength(8);
    cards.slice(1).forEach((c, i) => expect(c.law).not.toBe(cards[i].law));
    expect(new Set(cards.flatMap((c) => [c.a.text, c.b.text])).size).toBe(16); // nothing comes back so soon
    expect(await judge(uid(1), "a", cards[0].id, "a")).toMatchObject({ a: { told: { who: null } }, b: { told: { who: null } } });
    const skip = cards.map((c) => c.id);
    expect((await nextDuels(uid(1), skip, 8)).some((c) => skip.includes(c.id))).toBe(false);
  });

  it("silence the jester on a line once six citizens have written to it", async () => {
    for (const n of [1, 2, 3, 4, 5]) await wrote(n);
    const jester = async () => {
      const texts = new Set((await Promise.all([1, 2, 3].map(() => nextDuels(uid(9), [], 200)))).flat().filter((c) => c.side === "rebel" && c.law === palaceLaw(day())).flatMap((c) => [c.a.text, c.b.text]));
      return [...texts].filter((x) => !x.startsWith("Comeback of")).length;
    };
    expect(await jester()).toBe(1);
    await wrote(6);
    expect(await jester()).toBe(0);
  });

  it("put a fresh comeback first, and one whose writer judged 3 before all others", async () => {
    const old = [await wrote(1), await wrote(2), await wrote(3)];
    for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) await beats(old[x], old[y], 4);
    t += 60_000;
    const x = await wrote(4);
    for (const n of [50, 51, 52]) expect((await nextDuels(uid(n), [], 1))[0].id).toContain(x);

    const y = await wrote(5);
    const law = async (who: number) => (await nextDuels(uid(who), [], 20)).find((c) => !c.id.includes(y) && !c.id.includes(x))!;
    for (const helped of [1, 2, 3]) {
      await judge(uid(5), "a", (await law(5)).id, "a");
      expect((await mine(5)).helped).toBe(helped);
    }
    for (const n of [60, 61, 62]) expect((await nextDuels(uid(n), [], 1))[0].id).toContain(y);
    await judge(uid(5), "a", (await law(5)).id, "a");
    expect((await mine(5)).helped).toBe(3);

    // Among those at the front, the one with the fewest verdicts comes first.
    await beats(y, old[0], 6);
    const z = await wrote(6);
    await (await testDb()).db.collection<{ _id: string }>("g_comebacks").updateOne({ _id: z }, { $set: { helped: 3 } });
    for (const n of [70, 71, 72]) expect((await nextDuels(uid(n), [], 1))[0].id).toContain(z);
  });

  it("leave out whoever is blocked", async () => {
    const { id } = await open(1, 2);
    await wrote(1);
    await wrote(3);
    const sees1 = async (who: number) => JSON.stringify(await nextDuels(uid(who), [], 200)).includes("Comeback of 1.");
    expect(await sees1(2)).toBe(true);
    await end(uid(2), id, "block");
    expect(await sees1(2)).toBe(false);
  });

  it("count everything in a rush, at most 200 from one network per pair and 150 for one comeback", async () => {
    const [x, y, z] = [await wrote(1), await wrote(2), await wrote(3)];
    const rush = (id: string, from: number, n: number, pick: Seat) => Promise.allSettled(Array.from({ length: n }, (_, i) => judge(uid(from + i), "wifi", id, pick)));
    const ok = (r: PromiseSettledResult<unknown>[]) => r.filter((q) => q.status === "fulfilled").length;
    const forX = (id: string): Seat => (id.startsWith(x) ? "a" : "b");
    expect(ok(await rush(pair(x, y), 100, 60, forX(pair(x, y))))).toBe(60);
    expect(await mine(1)).toMatchObject({ wins: 60 });
    expect(await getDuel(pair(x, y), uid(1))).toMatchObject({ score: { judged: 60 } });
    expect(ok(await rush(pair(x, z), 300, 100, forX(pair(x, z))))).toBe(90);
    await beats(x, z);
    const [j, k] = await jesters("rebel");
    expect(ok(await rush(pair(j, k), 500, 160, "a"))).toBe(160); // the jester is never ranked, so a college may like him
  }, 20_000);

  it("promise the front of the queue only while somebody else is judging", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    expect(await isJudged(uid(1))).toBe(false);
    await judge(uid(9), "a", pair(x, y), "a");
    expect(await isJudged(uid(9))).toBe(false); // only they themselves
    expect((await getState(uid(1))).judging).toBe(true);
    expect((await news(uid(1), t)).judging).toBe(true);
    t += 91_000;
    expect((await news(uid(1), t)).judging).toBe(false);
  });

  it("show both sides what they met, win or lose, and how it stands", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    const [jester] = await jesters("rebel");
    expect(await mine(1)).toMatchObject({ won: null, lost: null });
    await beats(y, x);
    t += 1000;
    await beats(x, jester);
    const said = (await stored("g_comebacks", { _id: jester }))[0].text;
    expect(await mine(1)).toMatchObject({ lost: { duel: pair(x, y), text: "Comeback of 2.", who: { name: await nameOf(2) } }, won: { duel: pair(x, jester), text: said, who: null } });
    const names = [x, y].sort()[0] === x ? "a" : "b";
    expect((await getDuel(pair(x, y), uid(1)))).toMatchObject({ mine: names, score: { judged: 1 } });
    await hide("comeback", y);
    expect((await mine(1)).lost).toBeNull();
    expect(ownRuling({ judged: 0, forA: 0 }, "a", "Bo")).toBe("Nobody has judged these two yet.");
    expect(ownRuling({ judged: 3, forA: 1 }, "a", "Bo")).toBe("2 of 3 judges picked Bo. Judges have been wrong before.");
    expect(ownRuling({ judged: 3, forA: 1 }, "b", "Bo")).toBe("2 of 3 judges picked yours.");
    expect(ownRuling({ judged: 4, forA: 2 }, "b", "Bo")).toBe("Dead even: 2 against 2.");
    expect(ouch(pair(x, y))).toBe(ouch(pair(x, y)));
  });

  it("tell a judge what the others think, in numbers first and in percent from 10", () => {
    const names = { a: "Ann", b: "Bo" };
    const it = (forA: number, forB: number, pick: Seat) => ruling({ judged: forA + forB, forA }, pick, names);
    expect(it(1, 0, "a")).toBe("You’re the first to judge these two.");
    expect(it(3, 1, "a")).toBe("You and 2 of 3 others pick Ann.");
    expect(it(3, 1, "b")).toBe("You’re the only one for Bo so far.");
    expect(it(0, 4, "b")).toBe("You and all 3 others pick Bo.");
    expect(it(3, 3, "b")).toBe("Dead even: 3 against 3.");
    expect(it(23, 2, "b")).toBe("You’re in the 8% for Bo.");
    expect(it(3, 17, "b")).toBe("85% pick Bo, like you.");
    expect(it(12, 0, "a")).toBe("Everyone picks Ann.");
    for (let n = 1; n <= 30; n++) for (let a = 0; a <= n; a++) {
      if (a) expect(it(a, n - a, "a")).not.toMatch(/NaN|undefined|\b0 of|-/);
      if (a < n) expect(it(a, n - a, "b")).not.toMatch(/NaN|undefined|\b0 of|-/);
    }
  });

  it("allow one changeable reaction, to the comeback you picked", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    const id = pair(x, y);
    await expect(react(uid(9), "a", id, "😂")).rejects.toMatchObject({ status: 404 });
    await judge(uid(9), "a", id, "a");
    await react(uid(9), "a", id, "😂");
    await react(uid(9), "a", id, "🍅");
    await expect(react(uid(9), "a", id, "🍆")).rejects.toMatchObject({ status: 400 });
    expect(await getDuel(id, uid(9))).toMatchObject({ reaction: "🍅" });
    expect(await stored("g_reactions")).toMatchObject([{ item: x < y ? x : y, emoji: "🍅" }]);
    const [j, k] = await jesters("rebel");
    await judge(uid(9), "a", pair(j, k), "a");
    await expect(react(uid(9), "a", pair(j, k), "😂")).rejects.toMatchObject({ status: 404 }); // the jester has no heart
  });
});

describe("points and ranks", () => {
  it("give a point for each duel won, half against the jester, and titles for them", async () => {
    const [x, y] = [await wrote(1), await wrote(2, "rebel", "Hm.")];
    const [jester] = await jesters("rebel");
    expect(await me(1)).toMatchObject({ points: 0, title: "Citizen", up: { points: 3, title: nextTitle(0)!.title }, rank: null });
    await beats(x, y, 2);
    await beats(x, jester, 2);
    expect(await me(1)).toMatchObject({ points: 3, title: nextTitle(0)!.title });
    await beats(x, jester);
    expect((await me(1)).points).toBe(3);
    expect(await mine(1)).toMatchObject({ wins: 5, losses: 0 });
    expect(await me(2)).toMatchObject({ points: 0 });
    expect(nextTitle(1000)).toBeNull();
    t += DAY_MS;
    expect((await me(1)).points).toBe(0);
  });

  it("rank by the surely funniest comeback, from 5 verdicts", async () => {
    const c = (won: number, lost: number, jesterWon = 0, jesterLost = 0) => funny({ won, lost, jesterWon, jesterLost });
    expect(c(9, 1)).toBeGreaterThan(c(3, 0));
    expect(c(45, 5)).toBeGreaterThan(c(9, 1));
    expect(c(5, 0)).toBeGreaterThan(c(0, 0, 5, 0));
    expect(c(0, 0, 6, 0)).toBeCloseTo(c(3, 0));
    expect(c(0, 0)).toBe(0);
    expect(c(0, 7)).toBe(0);
    expect([1, 2, 3, 11, 22].map((place) => funniest({ place, side: "rebel" }))).toEqual(["funniest rebel", "2nd funniest rebel", "3rd funniest rebel", "11th funniest rebel", "22nd funniest rebel"]);

    const [x, y, z] = [await wrote(1), await wrote(2), await wrote(3)];
    await beats(x, y, 4);
    expect((await me(1)).rank).toBeNull();
    await beats(y, z, 2);
    await beats(x, z);
    expect((await me(1)).rank).toEqual({ place: 1, side: "rebel", comeback: x });
    expect((await me(2)).rank).toMatchObject({ place: 2 });
    expect((await me(3)).rank).toBeNull(); // 3 verdicts
  });

  it("name the heir only when the throne can fall", async () => {
    const lead = async (who: number, side: Side) => {
      const x = await wrote(who, side);
      await beats(x, (await jesters(side))[0], 6);
    };
    await lead(5, "obey");
    expect((await getState(null)).heir).toMatchObject({ if: "empty", name: await nameOf(5) });
    await clear();
    await reignOf1("obey");
    await lead(5, "obey");
    expect((await getState(null)).heir).toBeNull(); // the funniest, but no rebel
    await lead(6, "rebel");
    expect((await getState(uid(6))).heir).toEqual({ if: "rebels win", name: await nameOf(6), mine: true });
    expect((await me(6)).title).toBe("Heir to the throne");
  });

  it("give the throne to the funniest rebel, whoever has more votes or points", async () => {
    await reignOf1("rebel", "rebel", "rebel", "obey");
    const [x, y, o] = [await wrote(2), await wrote(3), await wrote(5, "obey")];
    const [jr, jo] = [(await jesters("rebel"))[0], (await jesters("obey"))[0]];
    await beats(y, jr, 8);
    await beats(x, jr, 6);
    await beats(jr, x, 6);
    await beats(o, jo, 20);
    t += DAY_MS;
    expect(await isRuler(3)).toBe(true);
    const name = await nameOf(3);
    expect((await getState(uid(3))).yesterday).toContain("You wrote the funniest comeback, so you rule now.");
    expect((await getState(uid(2))).yesterday).toBe(`75% rebelled. ${await nameOf(1)} has fallen. ${name} wrote the funniest comeback and rules now. You were the 2nd funniest rebel.`);
    expect((await getState(null)).history[0]).toContain(`${name} wrote the funniest comeback and took over.`);
    expect((await getState(null)).law.by).toBeNull();
  });

  it("open the throne to every voter when the ruler sleeps, and to nobody when they stay", async () => {
    await reignOf1("obey", "obey", "rebel");
    await beats(await wrote(2, "obey"), (await jesters("obey"))[0], 5);
    await writeLaw(uid(1), "Again.");
    t += DAY_MS;
    expect(await isRuler(1)).toBe(true);
    await cast(2, "obey");
    await beats(await wrote(2, "obey"), (await jesters("obey"))[0], 5);
    for (const n of [3, 4]) await cast(n, "obey");
    t += DAY_MS;
    expect(await isRuler(2)).toBe(true);
  });

  it("never crown the jester, or a hidden comeback", async () => {
    await reignOf1("rebel", "rebel", "rebel");
    const x = await wrote(2);
    await beats((await jesters("rebel"))[0], x, 9);
    const y = await wrote(3);
    await beats(y, x, 6);
    await remove("comeback", y);
    t += DAY_MS;
    const { history } = await getState(null);
    expect(history[0]).toContain("was drawn from the voters");
  });
});

describe("live arguments", () => {
  it("are offered only between people who are here, on different sides", async () => {
    await cast(1, "rebel");
    await cast(2, "obey");
    await cast(3, "rebel");
    expect(await offer(1)).toBe("nobody"); // nobody looked at their screen yet
    await online(2, 3);
    const l = (await news(uid(1), t)).live!;
    expect(l).toMatchObject({ kind: "offer", side: "obey", who: { name: await nameOf(2) } });
    expect(JSON.stringify(l)).not.toContain(uid(2));
    t += 16_000;
    expect(await offer(1)).toBe("nobody");
    await online(9);
    expect((await news(uid(9), t)).live).toBeNull(); // has not voted
  });

  it("start when the other accepts, or asked the same", async () => {
    await cast(1, "rebel");
    await cast(2, "obey");
    await online(1, 2);
    await expect(ask(uid(1), "a", "nobody")).rejects.toMatchObject({ status: 409 });
    const { id, status } = await ask(uid(1), "a", await offer(1));
    expect(status).toBe("asked");
    expect((await news(uid(2), t)).live).toMatchObject({ kind: "asked", id, side: "rebel", who: { name: await nameOf(1) } });
    expect((await news(uid(1), t)).live).toBeNull();
    await expect(answer(uid(1), id, true)).rejects.toMatchObject({ status: 409 });
    await expect(line(1, id)).rejects.toMatchObject({ status: 409 });
    expect(await answer(uid(2), id, true)).toMatchObject({ status: "open", mine: "b", turn: "a" });
    expect((await news(uid(1), t)).live).toEqual({ kind: "open", id });
    expect((await getState(uid(1))).fight).toMatchObject({ id, mine: "a" });

    for (let n = 10; n < 22; n += 2) {
      await cast(n, "rebel");
      await cast(n + 1, "obey");
      await online(n, n + 1);
      const [x, y] = [await offer(n), await offer(n + 1)];
      const both = await Promise.all([ask(uid(n), "a", x), ask(uid(n + 1), "b", y)]);
      expect(both.map((f) => f.id)[0]).toBe(both[1].id);
      expect((await getState(uid(n))).fight).toMatchObject({ status: "open" });
    }
  });

  it("leave in peace who said no, or did not answer", async () => {
    await cast(1, "rebel");
    await cast(2, "obey");
    await cast(3, "rebel");
    await online(1, 2, 3);
    const { id } = await ask(uid(1), "a", await offer(1));
    expect(await offer(3)).toBe("nobody"); // 2 has a question already
    await answer(uid(2), id, false);
    await online(1, 2, 3);
    expect([await offer(1), await offer(3)]).toEqual(["nobody", "nobody"]);
    t += 11 * 60_000;
    await online(1, 2, 3);
    expect(await offer(1)).toBe("nobody"); // once a day is enough
    const next = await ask(uid(3), "c", await offer(3));
    t += 26_000;
    expect(await live(uid(3), next.id, false)).toMatchObject({ status: "over", end: "declined" });
    await expect(answer(uid(2), next.id, true)).rejects.toMatchObject({ status: 409 });
  });

  it("take turns, three lines each, and go to the judges", async () => {
    const { id } = await open(1, 2);
    await expect(line(2, id)).rejects.toMatchObject({ status: 409 });
    await expect(line(3, id)).rejects.toMatchObject({ status: 404 });
    for (const bad of ["", "x".repeat(141), { $ne: "" }]) await expect(say(uid(1), id, bad)).rejects.toMatchObject({ status: 400 });
    const twice = await Promise.allSettled([line(1, id, "One."), line(1, id, "Two.")]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const who of [2, 1, 2, 1]) await line(who, id);
    expect(await line(2, id)).toMatchObject({ status: "over", end: "full", lines: { length: 6 } });
    for (const who of [1, 2]) expect((await nextCards(uid(who), [])).some((c) => c.kind === "fight")).toBe(false);
    const cards = await nextCards(uid(9), []);
    expect(cards.filter((c) => c.kind === "fight")).toMatchObject([{ id, score: null, pick: null }]);
    expect(cards[0].kind).toBe("duel");
    expect((await nextCards(uid(9), [id])).some((c) => c.kind === "fight")).toBe(false);

    await expect(judge(uid(1), "a", id, "a")).rejects.toMatchObject({ status: 403 });
    for (const [who, pick] of [[10, "a"], [11, "a"]] as const) await judge(uid(who), `x${who}`, id, pick);
    expect(await live(uid(1), id, false)).toMatchObject({ score: { winner: null } });
    expect(await judge(uid(12), "x12", id, "b")).toMatchObject({ pick: "b", score: { judged: 3, forA: 2, winner: "a" } });
    await expect(judge(uid(12), "x12", id, "b")).rejects.toMatchObject({ status: 409 });
    expect((await me(1)).points).toBe(0); // only comebacks bring points
    await react(uid(12), "a", id, "😂");
    await expect(react(uid(1), "a", id, "😂")).rejects.toMatchObject({ status: 403 });
  });

  it("show typing, and end after 60 seconds of silence, judged only if both spoke", async () => {
    const { id } = await open(1, 2);
    await live(uid(1), id, true);
    expect(await live(uid(2), id, false)).toMatchObject({ typing: true });
    t += 50_000;
    expect(await live(uid(2), id, false)).toMatchObject({ typing: false, endsAt: t + 10_000 });
    await live(uid(1), id, true); // still writing: more time
    t += 50_000;
    await line(1, id);
    t += 50_000;
    await live(uid(1), id, true); // not their turn: changes nothing
    t += 11_000;
    expect(await live(uid(2), id, false)).toMatchObject({ status: "over", end: "silence" });
    expect((await nextCards(uid(9), [])).some((c) => c.kind === "fight")).toBe(false);
    const both = await open(3, 4);
    await line(3, both.id);
    await line(4, both.id);
    t += 61_000;
    expect((await nextCards(uid(9), [])).some((c) => c.id === both.id)).toBe(true);
  });

  it("have no winner before both have written", async () => {
    for (const [a, b, lines] of [[1, 2, 0], [3, 4, 1]]) {
      const { id } = await open(a, b);
      if (lines) await line(a, id);
      expect(await end(uid(b), id, "concede")).toMatchObject({ status: "over", end: "left", score: { winner: null } });
      expect(await live(uid(a), id, false)).toMatchObject({ end: "left", score: { winner: null } });
      expect((await news(uid(a), 1)).items).toEqual([]);
    }
  });

  it("keep offering the same person until they are no longer free", async () => {
    for (const n of [11, 12, 13]) await cast(n, "obey");
    await cast(1, "rebel");
    const shown = async (keep: string) => {
      const { live: l } = await news(uid(1), t, keep);
      return l?.kind === "offer" ? l.to : "nobody";
    };
    await online(13);
    const first = await shown("");
    await online(11, 12);
    expect(await shown("")).not.toBe(first); // others would come first
    expect(await shown(first)).toBe(first);
    t += 16_000;
    await online(11, 12);
    expect(await shown(first)).not.toBe(first);
  });

  it("can be given up, left, or ended for good", async () => {
    const { id } = await open(1, 2);
    for (const who of [1, 2]) await line(who, id);
    const both = await Promise.allSettled([end(uid(1), id, "concede"), end(uid(2), id, "concede")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const left = await open(3, 4);
    expect(await end(uid(3), left.id, "leave")).toMatchObject({ end: "left", score: { winner: null } });
    await expect(end(uid(9), left.id, "leave")).rejects.toMatchObject({ status: 404 });
    await expect(end(uid(3), left.id, "win")).rejects.toMatchObject({ status: 400 });
    await end(uid(3), left.id, "block");
    t += DAY_MS;
    await cast(3, "rebel");
    await cast(4, "obey");
    await online(3, 4);
    expect([await offer(3), await offer(4)]).toEqual(["nobody", "nobody"]);
    expect((await nextCards(uid(9), [])).some((c) => c.kind === "fight")).toBe(false);
  });
});

describe("news", () => {
  it("tells you about every verdict on your comeback, with the other's name", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    const [jester] = await jesters("rebel");
    t += 60_000;
    const since = t;
    t += 1000;
    await beats(x, y, 2);
    await beats(jester, x);
    await react(uid(stranger - 1), "a", pair(x, y), "😂");
    const { items, now } = await news(uid(1), since);
    expect(items.filter((n) => n.kind === "win")).toMatchObject([{ about: x, who: { name: await nameOf(2) }, duel: pair(x, y), text: "Comeback of 2." }, { about: x }]);
    expect(items.filter((n) => n.kind === "loss")).toMatchObject([{ about: x, who: null, duel: pair(x, jester), text: expect.any(String) }]);
    expect(items.filter((n) => n.kind === "reaction")).toMatchObject([{ about: x, emoji: "😂" }]);
    expect(new Set(items.map((n) => n.id)).size).toBe(items.length);
    expect((await news(uid(2), since)).items.map((n) => n.kind)).toEqual(["loss", "loss"]);
    expect((await news(uid(9), since)).items).toEqual([]);
    t += 10_000;
    expect((await news(uid(1), now + 5000)).items).toEqual([]);
    expect(await news(null, since)).toMatchObject({ items: [], live: null });
  });

  it("says when there is something new to judge, but not about your own", async () => {
    await cast(9, "obey");
    t += 60_000;
    const since = t;
    t += 1000;
    expect((await news(uid(9), since)).fresh).toBe(false);
    await wrote(1);
    expect((await news(uid(9), since)).fresh).toBe(true);
    expect((await news(uid(1), since)).fresh).toBe(false);
  });

  it("tells both how their argument went", async () => {
    const since = t;
    const id = await finished(1, 2);
    for (const n of [10, 11, 12]) await judge(uid(n), `x${n}`, id, "a");
    expect((await news(uid(1), since)).items).toMatchObject([{ kind: "judging" }, { kind: "result", result: { won: true, votes: 3, judged: 3 } }]);
    expect((await news(uid(2), since)).items[1]).toMatchObject({ result: { won: false }, who: { name: await nameOf(1) } });
  });
});

describe("reports", () => {
  it("hide a comeback after 3 citizens on 3 networks, and an admin can bring it back for good", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    await beats(x, y, 6);
    const id = pair(x, y);
    await expect(report(uid(1), "a", "comeback", x)).rejects.toMatchObject({ status: 403 });
    for (const [who, ip] of [[3, "a"], [3, "b"], [3, "c"], [4, "a"], [5, "b"]] as const) await report(uid(who), ip, "comeback", x);
    expect(await getDuel(id, null)).not.toBeNull(); // 3 citizens, but on 2 networks
    expect((await nextDuels(uid(3), [], 200)).some((c) => c.id.includes(x))).toBe(false); // gone for who reported it
    expect((await me(1)).points).toBe(6);
    await report(uid(6), "c", "comeback", x);
    expect(await getDuel(id, null)).toBeNull();
    expect(await me(1)).toMatchObject({ points: 0, rank: null });
    expect((await getState(uid(1))).laws[0].mine).toBeNull();
    await expect(judge(uid(7), "a", id, "a")).rejects.toMatchObject({ status: 404 });
    expect(await listReported()).toMatchObject([{ kind: "comeback", id: x, reports: 4, networks: 3, status: "hidden", cleared: false, text: "Comeback of 1." }]);

    await restore("comeback", x);
    for (const n of [7, 8, 9]) await report(uid(n), `z${n}`, "comeback", x);
    expect(await getDuel(id, null)).not.toBeNull();
    await remove("comeback", x);
    expect(await listReported()).toEqual([]);
    await expect(restore("comeback", x)).rejects.toMatchObject({ status: 404 });
    expect(JSON.stringify(await stored("g_comebacks"))).not.toContain("Comeback of 1.");
  });

  it("work on arguments, not on the jester", async () => {
    const id = await finished(1, 2);
    for (const n of [3, 4, 5]) await report(uid(n), `r${n}`, "fight", id);
    expect((await nextCards(uid(9), [])).some((c) => c.kind === "fight")).toBe(false);
    await remove("fight", id);
    expect(JSON.stringify(await stored("g_fights"))).not.toContain("Line of");
    await expect(report(uid(3), "a", "comeback", (await jesters("rebel"))[0])).rejects.toMatchObject({ status: 404 });
    for (const [kind, what] of [["meme", id], ["fight", { $ne: "" }]]) await expect(report(uid(3), "a", kind, what)).rejects.toMatchObject({ status: 400 });
  });

  it("flag the law in force instead of hiding it, and never touch palace laws", async () => {
    await expect(report(uid(3), "a", "today", day())).rejects.toMatchObject({ status: 404 });
    await reignOf1();
    await ruler(); // the first visit of the day
    await expect(report(uid(1), "a", "today", day())).rejects.toMatchObject({ status: 403 });
    for (const n of [5, 6, 7]) await report(uid(n), `n${n}`, "today", day());
    expect((await getState(null)).law.text).toBe("Naps are mandatory.");
    expect(await listReported()).toMatchObject([{ kind: "today", id: day(), status: "flagged", reports: 3 }]);
    await remove("today", day());
    const state = await getState(null);
    expect(state.law).toMatchObject({ text: palaceLaw(day()), by: null });
    expect(state.ruler!.atStake).toBe(false);
    expect(await listReported()).toEqual([]);
  });

  it("take the comebacks to a deleted law with it", async () => {
    await crown(uid(1));
    await writeLaw(uid(1), "Naps are mandatory.", "You yawned first.");
    t += DAY_MS;
    const x = await wrote(2);
    const y = await wrote(3);
    await remove("today", day());
    expect(await getDuel(pair(x, y), null)).toBeNull();
    expect(JSON.stringify(await getState(uid(2)))).not.toContain("You yawned first.");
    await comeback(uid(2), "a", "law", "rebel", "And another one.");
  });
});

describe("an admin during the launch", () => {
  it("sees a change at once, although the server keeps shared things for a moment", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    setKeeping(true);
    const shows = async (id: string) => (await nextDuels(uid(9), [], 30)).some((c) => c.id.includes(id));
    expect([await shows(x), await shows(y)]).toEqual([true, true]);
    await hide("comeback", x);
    expect([await shows(x), await shows(y)]).toEqual([false, true]);
    const before = (await getState(uid(1))).split!;
    await Promise.all([3, 4, 5].map((n) => cast(n, "obey")));
    expect((await getState(uid(1))).split!.obey).toBeGreaterThan(before.obey);
    await crown(uid(5));
    expect((await getState(uid(5))).me!.isRuler).toBe(true);
    t += DAY_MS; // a new day does not wait for anything kept
    expect((await getState(uid(5))).law.day).toBe(day());
    expect((await getState(uid(5))).me!.vote).toBeNull();
  });

  it("finds what was written, hides it at once and can undo that", async () => {
    const [x, y] = [await wrote(1), await wrote(2)];
    t += 1000;
    const fight = await finished(3, 4);
    const recent = await listRecent();
    expect(recent[0]).toMatchObject({ kind: "fight", id: fight, names: [await nameOf(3), await nameOf(4)] });
    expect(recent.slice(1).map((r) => r.id).sort()).toEqual([x, y].sort());
    await hide("comeback", x);
    await hide("fight", fight);
    expect(await getDuel(pair(x, y), null)).toBeNull();
    expect((await nextCards(uid(9), [])).some((c) => c.kind === "fight" || c.id.includes(x))).toBe(false);
    expect((await listRecent()).filter((r) => r.hidden)).toHaveLength(2);
    await restore("comeback", x);
    expect(await getDuel(pair(x, y), null)).not.toBeNull();
    await expect(hide("today", day())).rejects.toMatchObject({ status: 400 });
    await expect(hide("comeback", "nope")).rejects.toMatchObject({ status: 404 });
  });

  it("gives whoever has a name another one, everywhere", async () => {
    await reignOf1();
    await ruler();
    const name = await nameOf(1);
    expect(await rename(name)).toBe(1);
    expect(JSON.stringify(await getState(null))).not.toContain(name);
    for (const bad of ["Nobody 10", { $ne: "" }]) await expect(rename(bad)).rejects.toBeInstanceOf(Error);
  });
});

describe("citizens", () => {
  it("get a name and face on their first action, and can re-roll and change them everywhere", async () => {
    expect((await getState(uid(1))).me).toBeNull();
    const id = pair(await wrote(1), await wrote(2));
    const before = await me(1);
    expect(FACES).toContain(before.face);
    const face = FACES.find((f) => f !== before.face)!;
    await changeMe(uid(1), "a", { face });
    await changeMe(uid(1), "a", { newName: true });
    const after = await me(1);
    expect(after).toMatchObject({ face });
    const duel = (await getDuel(id, uid(2)))!;
    expect([duel.a.told!.who, duel.b.told!.who]).toContainEqual(expect.objectContaining({ name: after.name, face }));
    for (const bad of [{ face: "../secret" }, { face: 5 }, {}, { newName: "King Bob" }]) {
      await expect(changeMe(uid(1), "a", bad)).rejects.toMatchObject({ status: 400 });
    }
  });

  it("get a face that neither the ruler nor the latest writers have", async () => {
    await reignOf1();
    for (let n = 10; n < 18; n++) await wrote(n);
    const taken = new Set((await Promise.all([1, 10, 11, 12, 13, 14, 15, 16, 17].map(me))).map((p) => p.face));
    for (let n = 20; n < 32; n++) {
      await cast(n, "rebel");
      expect(taken.has((await me(n)).face)).toBe(false);
    }
  });

  it("see what they have done", async () => {
    expect(await recordOf(uid(1))).toEqual({ days: 0, wins: 0, reigns: 0 });
    await beats(await wrote(1), await wrote(2), 5);
    t += DAY_MS;
    await getState(null);
    expect(await recordOf(uid(1))).toMatchObject({ wins: 5, reigns: 1 });
  });
});

describe("sharing and stats", () => {
  it("shares the question, never who is ahead", async () => {
    await reignOf1("rebel", "rebel", "obey");
    expect(shareToday(await getState(uid(2)))).toMatchObject({ text: "Today’s law in Memeostan: “Naps are mandatory.” Obey or rebel?", path: `/?d=${day()}` });
    expect(shareToday(await getState(uid(1))).text).toBe("I rule Memeostan today. My law: “Naps are mandatory.” Obey or rebel?");
    const id = pair(await wrote(2), await wrote(3));
    const { line: said } = (await getDuel(id, null))!;
    expect(shareDuel(id, said.text)).toEqual({ text: `“${said.text}” Which comeback is funnier?`, path: `/c/${id}`, id });
  });

  it("counts visitors, voters, writers, judges and shares per day", async () => {
    const visit = (ip: string, from = "") => gameRoute(new Request(`http://x/api/game${from}`, { headers: { "x-forwarded-for": ip } }));
    await crown(uid(99)); // so that nobody below is drawn for an empty throne
    await visit("1.1.1.1");
    await cast(1, "obey");
    await cast(3, "obey");
    t += DAY_MS;
    await Promise.all([visit("1.1.1.1"), visit("1.1.1.1"), visit("2.2.2.2", "?from=x")]);
    const id = pair(await wrote(1), await wrote(2));
    await cast(3, "rebel");
    await judge(uid(3), "a", id, "a");
    for (const what of [id, id, undefined, undefined]) await recordShare("a", what);
    await expect(recordShare("a", "nope")).rejects.toMatchObject({ status: 404 });
    const days = await dailyStats();
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ day: day(), visitors: 2, returningVisitors: 1, fromX: 1, voters: 3, returningVoters: 2, writers: 2, judges: 1, arguers: 0, shares: 2 });
    expect(days[1]).toMatchObject({ visitors: 1, voters: 2, returningVoters: 0 });
  });
});

describe("routes", () => {
  const url = "http://memeostan.test/api";
  const from = { host: "memeostan.test", origin: "http://memeostan.test", "x-forwarded-for": "6.6.6.6, 1.2.3.4" };
  const send = (route: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = {}) =>
    route(new Request(url, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    }));

  it("makes an httpOnly identity on the first vote, or the first verdict on a shared duel", async () => {
    const res = await send(voteRoute, { side: "rebel" }, from);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^mm_uid=[a-f0-9]{32}; .*HttpOnly; SameSite=Lax/);
    expect((await res.json()).state).toMatchObject({ me: { vote: "rebel" }, split: { rebel: 100 } });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const again = await send(voteRoute, { side: "rebel" }, { ...from, cookie });
    expect([again.status, again.headers.get("set-cookie")]).toEqual([409, null]);
    const first = await send(judgeRoute, { id: pair(await wrote(1), await wrote(2)), pick: "a" }, from);
    expect(first.headers.get("set-cookie")).toMatch(/^mm_uid=/);
  });

  it("refuses cross-site writes, oversized and malformed bodies", async () => {
    for (const h of [{ origin: "https://evil.test" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      expect((await send(voteRoute, { side: "obey" }, h)).status).toBe(403);
    }
    expect((await send(voteRoute, "x".repeat(5000))).status).toBe(413);
    expect((await send(voteRoute, "{}", { "content-type": "text/plain" })).status).toBe(415);
    expect((await send(voteRoute, "null")).status).toBe(400);
    expect((await send(judgeRoute, { id: { $ne: null }, pick: "a" })).status).toBe(404);
  });

  it("disables admin without a key and checks it with one", async () => {
    const call = (body: object, key: string) => send(adminRoute, body, { "x-admin-key": key });
    delete process.env.ADMIN_KEY;
    expect((await call({ op: "crown" }, "")).status).toBe(404);
    process.env.ADMIN_KEY = "sesame";
    expect((await call({ op: "crown" }, "wrong")).status).toBe(403);
    expect((await (await call({ op: "crown" }, "sesame")).json()).state.me.isRuler).toBe(true);
    const id = await wrote(1);
    await report(uid(3), "a", "comeback", id);
    expect((await (await call({ op: "reported" }, "sesame")).json()).items).toMatchObject([{ id, status: "visible" }]);
    expect((await (await call({ op: "delete", kind: "comeback", id }, "sesame")).json()).items).toEqual([]);
    expect((await call({ op: "restore", kind: "comeback", id }, "sesame")).status).toBe(404);
    expect((await call({ op: "stats" }, "sesame")).status).toBe(200);
    delete process.env.ADMIN_KEY;
  });
});

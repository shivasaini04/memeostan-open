// Runs against a real MongoDB, only ever the memeostan_test database.
import { Binary } from "mongodb";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as judgeRoute } from "../../app/api/game/judge/route";
import { GET as gameRoute } from "../../app/api/game/route";
import { POST as voteRoute } from "../../app/api/game/vote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { shareFight, shareToday } from "../../components/game/client";
import { connectToDatabase } from "../mongodb";
import { crown, deleteMeme, recordShare, vote, writeLaw } from "./actions";
import { FACES } from "./faces";
import { news } from "./feed";
import { end, live, match, say, topics } from "./fights";
import { freshFights, getFight, judge, nextFights, react } from "./judging";
import { palaceLaw, parseLaw, PREPARED } from "./laws";
import { getMeme } from "./memes";
import { changeMe, recordOf } from "./players";
import { listReported, remove, report, restore } from "./reports";
import { percent, ruling } from "./score";
import { forgetRace, nextTitle, persons, ranking } from "./standings";
import { dailyStats } from "./stats";
import { getState } from "./store";
import { DAY_MS, dayOf, setClock } from "./time";
import { TOPICS, topicsFor } from "./topics";
import type { FightView, Seat, Side } from "./types";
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
  forgetRace();
  for (const name of ["MIN_VOTES", "SILENCE_MINUTES", "HOLD_SECONDS"]) delete process.env[`MEMEOSTAN_${name}`];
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

const flip = (side: Side): Side => (side === "obey" ? "rebel" : "obey");
/** Their next line in this argument. */
const line = (who: number, id: string, text = `Line of ${who}.`) => say(uid(who), `say${who}`, { id }, text);
/** An opening line, on today's law for those who voted, else on the topic given. */
const opening = (who: number, side: Side, topic = "law", text = `Opening of ${who}.`) =>
  say(uid(who), `say${who}`, { topic, side }, text);
/** Two citizens with one line each: `a` opened for this side, `b` answered. */
async function open(a: number, b: number, side: Side = "rebel", topic = "law") {
  await cast(a, side).catch(() => {});
  await cast(b, flip(side)).catch(() => {});
  const { id } = await opening(a, side, topic);
  return line(b, id);
}
/** The same, with all three lines each. */
async function finished(a: number, b: number, side: Side = "rebel", topic = "law") {
  const { id } = await open(a, b, side, topic);
  for (const who of [a, b, a]) await line(who, id);
  return (await line(b, id)).id;
}
let stranger = 1000;
/** Fresh strangers judge an argument: so many for a, so many for b. */
async function judged(id: string, forA: number, forB: number) {
  for (let i = 0; i < forA + forB; i++) {
    const n = ++stranger;
    await judge(uid(n), `jip${n}`, id, i < forA ? "a" : "b");
  }
}
const me = async (who: number) => (await getState(uid(who))).me!;
const fightOf = async (who: number, id: string) => (await getState(uid(who))).fights.find((f) => f.id === id)!;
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
    expect(PREPARED.length).toBeGreaterThanOrEqual(40);
    expect(new Set(PREPARED).size).toBe(PREPARED.length);
    for (const text of PREPARED) {
      expect(parseLaw(text), text).toBe(text);
      expect(isAbusive(text), text).toBe(false);
    }
    expect(palaceLaw("2027-01-04")).toBe(palaceLaw("2027-01-04"));
    expect(palaceLaw("2027-01-04")).not.toBe(palaceLaw("2027-01-05"));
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

  it("allows 30 votes a day per network, for a whole café voting at once too", async () => {
    const rush = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => cast(i + 1, "obey", "wifi")));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    const voted = rush.findIndex((r) => r.status === "fulfilled") + 1;
    const refused = rush.findIndex((r) => r.status === "rejected") + 1;
    await expect(cast(voted, "obey", "wifi")).rejects.toMatchObject({ status: 409 });
    await expect(cast(refused, "obey", "wifi")).rejects.toMatchObject({ status: 429 });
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
    await changeMe(uid(9), "x", { newName: true }); // a known citizen who has not voted
    const fresh = await getState(uid(9));
    expect(fresh.me!.vote).toBeNull();
    expect(fresh.split).toBeNull();
    expect(JSON.stringify(fresh)).not.toContain("67");
    expect((await getState(uid(2))).split).toEqual({ obey: 33, rebel: 67, total: null });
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
  it("topples the ruler when rebels win; without an argument won it draws from all voters, both sides", async () => {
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
      await expect(opening(4, "obey", "law", text)).rejects.toMatchObject({ status: 400 });
    }
    await opening(4, "obey", "law", "Damn right, holy shit.");
    await crown(uid(1));
    for (const text of ["Everyone is a chutiya.", "Say n i g g e r today.", "Fuck the goat.", "Follow @goat."]) {
      await expect(writeLaw(uid(1), text)).rejects.toMatchObject({ status: 400 });
    }
    await writeLaw(uid(1), "Bring a pakki excuse.");
  });
});

describe("matching", () => {
  it("needs a vote first, and your side on the law is your vote", async () => {
    await expect(match(uid(1), "law", "obey")).rejects.toMatchObject({ status: 403 });
    await expect(opening(1, "obey")).rejects.toMatchObject({ status: 403 });
    await cast(1, "obey");
    expect(await match(uid(1), "law", "rebel")).toBeNull();
    expect(await opening(1, "rebel")).toMatchObject({ aSide: "obey", status: "waiting", mine: "a", b: null, law: palaceLaw(day()) });
    await cast(2, "obey");
    expect(await match(uid(2), "law", "obey")).toBeNull(); // same side
    await cast(3, "rebel");
    const found = (await match(uid(3), "law", "rebel"))!;
    expect(found).toMatchObject({ aSide: "obey", mine: null, lines: [{ by: "a", text: "Opening of 1." }], a: { name: await nameOf(1), title: "Citizen" } });
    expect(JSON.stringify(found)).not.toContain(uid(1));
    for (const bad of ["nope", undefined, { $ne: "" }]) await expect(match(uid(3), bad, "obey")).rejects.toMatchObject({ status: 404 });
    await expect(match(uid(3), topicsFor(day())[0].id, "maybe")).rejects.toMatchObject({ status: 400 });
  });

  it("keeps a line for whoever was shown it, for a while, longer if they type", async () => {
    for (const n of [2, 3]) await cast(n, "rebel");
    await cast(1, "obey");
    const { id } = await opening(1, "obey");
    expect((await match(uid(2), "law", "rebel"))!.id).toBe(id);
    expect(await match(uid(3), "law", "rebel")).toBeNull();
    await expect(line(3, id)).rejects.toMatchObject({ status: 409 });
    await expect(live(uid(3), id, true)).rejects.toMatchObject({ status: 403 });
    t += 110_000;
    await live(uid(2), id, true);
    t += 110_000;
    expect(await match(uid(3), "law", "rebel")).toBeNull();
    t += 11_000;
    expect((await match(uid(3), "law", "rebel"))!.id).toBe(id);
    await expect(line(2, id)).rejects.toMatchObject({ status: 409, message: "Someone else answered first." });
    expect(await line(3, id)).toMatchObject({ status: "open", mine: "b", turn: "a" });
  });

  it("gives one line to one person when many come at once", async () => {
    await cast(1, "obey");
    const { id } = await opening(1, "obey");
    for (let n = 2; n < 12; n++) await cast(n, "rebel");
    const rush = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => line(i + 2, id)));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await fightOf(1, id)).toMatchObject({ status: "open", lines: { length: 2 } });
  });

  it("joins two who both open, instead of leaving both waiting", async () => {
    await cast(1, "obey");
    await cast(2, "rebel");
    const { id } = await opening(1, "obey");
    expect(await opening(2, "rebel")).toMatchObject({ id, mine: "b", status: "open" });
  });

  it("joins them also when they open at the very same moment", async () => {
    for (let n = 10; n < 34; n += 2) {
      await Promise.all([cast(n, "obey"), cast(n + 1, "rebel")]);
      const [x, y] = await Promise.all([opening(n, "obey"), opening(n + 1, "rebel")]);
      const stored = await (await testDb()).db.collection("g_fights").find({ $or: [{ a: uid(n) }, { b: uid(n) }, { a: uid(n + 1) }, { b: uid(n + 1) }] }).toArray();
      expect(stored).toMatchObject([{ status: "open", lines: { length: 2 } }]);
      expect(new Set([x.id, y.id])).toEqual(new Set([stored[0]._id]));
    }
  });

  it("never matches anyone with themselves, twice on a topic, with someone blocked or reported", async () => {
    const [x, y, z] = topicsFor(day()).map((s) => s.id);
    await cast(1, "obey");
    await opening(1, "obey", x);
    expect(await match(uid(1), x, "rebel")).toBeNull(); // and their side is settled
    expect((await opening(1, "rebel", x)).aSide).toBe("obey");
    await cast(2, "rebel");
    const first = (await match(uid(2), x, "rebel"))!;
    await line(2, first.id);
    expect(await match(uid(2), x, "rebel")).toBeNull(); // the second line of 1 on x
    await opening(1, "obey", y);
    expect(await match(uid(2), y, "rebel")).not.toBeNull(); // another topic is fine
    await expect(end(uid(3), first.id, "block")).rejects.toMatchObject({ status: 404 });
    await end(uid(1), first.id, "block");
    expect(await match(uid(2), y, "rebel")).toBeNull();
    t += 4 * DAY_MS;
    for (const n of [1, 2, 3]) await cast(n, n === 1 ? "obey" : "rebel");
    await opening(2, "rebel");
    expect(await match(uid(1), "law", "obey")).toBeNull(); // for good

    const { id } = await opening(1, "obey", "law");
    await match(uid(3), "law", "rebel");
    await report(uid(3), "a", "fight", id);
    expect(await match(uid(3), "law", "rebel")).toBeNull();
    const other = topicsFor(day())[0].id;
    await opening(1, "obey", other);
    expect(await match(uid(3), other, "rebel")).toBeNull();
    expect((await topics(uid(3))).find((s) => s.id === other)!.waiting).toEqual({ obey: 0, rebel: 0 });
    expect(z).toBeDefined();
  });

  it("prefers the ruler, then whoever is here, then who waited longest", async () => {
    await reignOf1();
    for (const n of [2, 3]) await cast(n, "obey");
    await opening(2, "obey");
    t += 60_000;
    await opening(3, "obey");
    t += 60_000;
    const first = async (who: number) => {
      await cast(who, "rebel");
      return (await match(uid(who), "law", "rebel"))!.a;
    };
    expect((await first(10)).name).toBe(await nameOf(2));
    t += 200_000;
    await news(uid(3), t); // their screen is on
    expect((await first(11)).name).toBe(await nameOf(3));
    expect(await opening(1, "obey")).toMatchObject({ aSide: "obey", a: { title: "Ruler" } });
    expect(await first(12)).toMatchObject({ name: await nameOf(1), title: "Ruler" });
  });

  it("offers today's law and five topics a day, with honest numbers", async () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(60);
    expect(new Set([...TOPICS, ...PREPARED]).size).toBe(TOPICS.length + PREPARED.length);
    for (const text of TOPICS) {
      expect(parseLaw(text), text).toBe(text);
      expect(isAbusive(text), text).toBe(false);
    }
    const days = Array.from({ length: TOPICS.length / 5 }, (_, i) => topicsFor(dayOf(MONDAY + i * DAY_MS)).map((s) => s.law));
    expect(days.every((d) => d.length === 5)).toBe(true);
    expect(new Set(days.flat()).size).toBe(TOPICS.length);

    await cast(1, "obey");
    await cast(2, "rebel");
    const topic = topicsFor(day())[2].id;
    await opening(1, "obey", topic);
    const seen = await topics(uid(2));
    expect(seen.map((s) => s.id)).toEqual(["law", ...topicsFor(day()).map((s) => s.id)]);
    expect(seen[0]).toMatchObject({ side: "rebel", waiting: { obey: 0, rebel: 0 } });
    expect(seen[3]).toMatchObject({ side: null, waiting: { obey: 1, rebel: 0 } });
    expect((await topics(uid(1)))[3]).toMatchObject({ side: "obey", waiting: { obey: 0, rebel: 0 } });
  });

  it("allows five open arguments at once", async () => {
    await cast(1, "obey");
    const all = topicsFor(day()).map((s) => s.id);
    const { id } = await opening(1, "obey");
    for (const topic of all.slice(0, 4)) await opening(1, "obey", topic);
    await expect(opening(1, "obey", all[4])).rejects.toMatchObject({ status: 409 });
    await expect(match(uid(1), all[4], "obey")).rejects.toMatchObject({ status: 409 });
    expect((await getState(uid(1))).fights).toHaveLength(5);
    await end(uid(1), id, "leave"); // takes the line back
    expect((await getState(uid(1))).fights).toHaveLength(4);
    await opening(1, "obey", all[4]);
  });
});

describe("arguments", () => {
  it("take turns, three lines each, and are then over", async () => {
    const { id } = await open(1, 2);
    await expect(line(2, id)).rejects.toMatchObject({ status: 409 });
    await expect(line(3, id)).rejects.toMatchObject({ status: 409, message: "Someone else answered first." });
    for (const bad of ["", "  ", "x".repeat(141), { $ne: "" }]) await expect(say(uid(1), "a", { id }, bad)).rejects.toMatchObject({ status: 400 });
    const twice = await Promise.allSettled([line(1, id, "One."), line(1, id, "Two."), line(1, id, "Three.")]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await line(2, id, "x".repeat(140));
    await line(1, id);
    const over = await line(2, id);
    expect(over).toMatchObject({ status: "over", end: "full", mine: "b" });
    expect(over.lines.map((l) => l.by).join("")).toBe("ababab");
    await expect(line(1, id)).rejects.toMatchObject({ status: 409 });
    for (const bad of ["nope", "f".repeat(24), { $ne: null }]) await expect(say(uid(1), "a", { id: bad }, "Hi.")).rejects.toMatchObject({ status: 404 });
  });

  it("show who is here and typing, only to the two of them", async () => {
    const { id } = await open(1, 2);
    expect(await live(uid(2), id, false)).toMatchObject({ here: true, typing: false });
    await live(uid(1), id, true);
    expect(await live(uid(2), id, false)).toMatchObject({ typing: true });
    t += 5000;
    expect(await live(uid(2), id, false)).toMatchObject({ here: true, typing: false });
    t += 20_000;
    expect(await live(uid(2), id, false)).toMatchObject({ here: false });
    await expect(live(uid(3), id, false)).rejects.toMatchObject({ status: 403 });
  });

  it("end at once when someone concedes, and the other has won", async () => {
    const { id } = await open(1, 2);
    const result = await end(uid(2), id, "concede");
    expect(result).toMatchObject({ status: "over", end: "conceded", score: { winner: "a" } });
    expect(await me(1)).toMatchObject({ wins: 1, title: "Heir to the throne" });
    expect(await me(2)).toMatchObject({ wins: 0, title: "Citizen" });
    expect(await nextFights(uid(9), [])).toEqual([]);
    await expect(judge(uid(9), "a", id, "a")).rejects.toMatchObject({ status: 404 });
    for (const who of [1, 2]) await expect(end(uid(who), id, "concede")).rejects.toMatchObject({ status: 409 });
    const waiting = await opening(1, "rebel");
    await expect(end(uid(1), waiting.id, "concede")).rejects.toMatchObject({ status: 409 });
    for (const bad of ["win", undefined]) await expect(end(uid(1), id, bad)).rejects.toMatchObject({ status: 400 });
  });

  it("count one win when both concede at the same moment", async () => {
    const { id } = await open(1, 2);
    const both = await Promise.allSettled([end(uid(1), id, "concede"), end(uid(2), id, "concede")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await me(1)).wins + (await me(2)).wins).toBe(1);
  });

  it("can be left without a winner", async () => {
    const { id } = await open(1, 2);
    expect(await end(uid(1), id, "leave")).toMatchObject({ status: "over", end: "left", score: { winner: null } });
    await expect(line(1, id)).rejects.toMatchObject({ status: 409 });
    expect(await getFight(id, null)).toBeNull();
    expect(await nextFights(uid(9), [])).toEqual([]);
  });

  it("go to the judges after 30 minutes of silence, if both have spoken", async () => {
    const { id } = await open(1, 2);
    await cast(3, "obey");
    const waiting = await opening(3, "obey");
    t += 29 * 60_000;
    await line(1, id);
    t += 29 * 60_000;
    expect((await fightOf(1, id)).status).toBe("open");
    t += 2 * 60_000;
    expect(await fightOf(1, id)).toMatchObject({ status: "over", end: "silence" });
    expect((await fightOf(3, waiting.id)).status).toBe("waiting");
    expect((await nextFights(uid(9), [])).map((f) => f.id)).toEqual([id]);
    process.env.MEMEOSTAN_SILENCE_MINUTES = "1";
    const next = await open(4, 5, "obey");
    t += 61_000;
    expect((await fightOf(4, next.id)).end).toBe("silence");
  });

  it("end with their day", async () => {
    t = MONDAY + DAY_MS - 60_000;
    const { id } = await open(1, 2);
    await cast(3, "rebel");
    await opening(3, "rebel");
    t += 5000;
    const asked = t;
    t += 120_000;
    expect((await getState(uid(1))).fights).toEqual([]);
    expect((await news(uid(1), asked)).items).toMatchObject([{ kind: "judging", fight: id }]);
    await expect(line(1, id)).rejects.toMatchObject({ status: 404 });
    await expect(end(uid(1), id, "concede")).rejects.toMatchObject({ status: 409 });
    await cast(4, "obey");
    expect(await match(uid(4), "law", "obey")).toBeNull();
    expect(await nextFights(uid(9), [])).toMatchObject([{ id, past: true }]);
  });

  it("are limited per citizen", async () => {
    await cast(1, "obey");
    const rush = await Promise.allSettled(Array.from({ length: 50 }, () => say(uid(1), "a", { id: "f".repeat(24) }, "Hi.")));
    expect(rush.filter((r) => r.status === "rejected" && r.reason.status === 429).length).toBeGreaterThanOrEqual(10);
  });
});

describe("judging", () => {
  it("is once per citizen, never of one's own, and shows the score only afterwards", async () => {
    const id = await finished(1, 2);
    for (const who of [1, 2]) await expect(judge(uid(who), "a", id, "a")).rejects.toMatchObject({ status: 403 });
    await judged(id, 2, 0);
    const [card] = await nextFights(uid(9), []);
    expect(card).toMatchObject({ id, score: null, pick: null, mine: null });
    expect(await getFight(id, null)).toMatchObject({ score: null });
    expect((await freshFights(uid(9), 0))[0].score).toBeNull();
    const twice = await Promise.allSettled([judge(uid(9), "a", id, "a"), judge(uid(9), "b", id, "b")]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getFight(id, uid(9)))!.score!.judged).toBe(3);
    expect(await nextFights(uid(9), [])).toEqual([]);
    for (const bad of ["nope", "f".repeat(24), undefined, { $ne: null }]) await expect(judge(uid(8), "a", bad, "a")).rejects.toMatchObject({ status: 404 });
    await expect(judge(uid(8), "a", id, "obey")).rejects.toMatchObject({ status: 400 });
  });

  it("takes at most 30 verdicts from one network, and counts all of a rush", async () => {
    const id = await finished(1, 2);
    const rush = await Promise.allSettled(Array.from({ length: 36 }, (_, i) => judge(uid(100 + i), "cafe", id, i % 3 ? "a" : "b")));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    const { score } = await fightOf(1, id);
    expect(score!.judged).toBe(30);
    expect(score!.winner).toBe("a");
  });

  it("needs three judges and a majority, and changes its mind with them", async () => {
    const id = await finished(1, 2);
    const winner = async () => (await fightOf(1, id)).score!.winner;
    await judged(id, 1, 1);
    expect([await winner(), (await me(1)).wins]).toEqual([null, 0]);
    await judged(id, 1, 0);
    expect([await winner(), (await me(1)).wins]).toEqual(["a", 1]);
    await judged(id, 0, 1);
    expect(await winner()).toBe("a"); // even
    await judged(id, 0, 1);
    expect([await winner(), (await me(1)).wins, (await me(2)).wins]).toEqual(["b", 0, 1]);
  });

  it("brings what needs judges first, the latest first, then the rest and earlier days", async () => {
    const [x, y] = topicsFor(day()).map((s) => s.id);
    const old = await finished(1, 2);
    t += DAY_MS;
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await cast(n, n % 2 ? "rebel" : "obey");
    const [tx, ty] = topicsFor(day()).map((s) => s.id);
    const busy = await finished(1, 2, "rebel", tx);
    await judged(busy, 3, 3);
    const p = await finished(3, 4, "rebel", tx);
    t += 1000;
    const q = await finished(5, 6, "rebel", ty);
    t += 1000;
    const r = await finished(7, 8, "rebel", ty);
    const ids = async (who: number, skip: string[] = []) => (await nextFights(uid(who), skip)).map((f) => f.id);
    expect(await ids(90)).toEqual([r, p, q, busy, old]);
    expect(await ids(5)).toEqual([r, p, old, busy]); // not one topic twice in a row
    expect(await ids(90, [r, p])).toEqual([q, busy, old]);
    expect(await nextFights(null, [])).toEqual([]);
    expect([x, y]).not.toContain(tx);
  });

  it("tells a judge what the others think, in numbers first and in percent from 10", () => {
    const names = { a: "Ann", b: "Bo" };
    const it = (forA: number, forB: number, pick: Seat) => ruling({ judged: forA + forB, forA }, pick, names);
    expect(it(1, 0, "a")).toBe("You’re the first judge. Three can decide it.");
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

  it("allows one changeable reaction, never to one's own argument", async () => {
    const id = await finished(1, 2);
    await react(uid(3), "a", id, "😂");
    await Promise.all(["👑", "👑", "👑"].map((e) => react(uid(3), "a", id, e)));
    expect((await getFight(id, uid(3)))!.reaction).toBe("👑");
    expect(await (await testDb()).db.collection("g_reactions").countDocuments()).toBe(1);
    await expect(react(uid(1), "a", id, "👑")).rejects.toMatchObject({ status: 403 });
    for (const bad of ["💩", undefined, { $ne: "" }]) await expect(react(uid(3), "a", id, bad)).rejects.toMatchObject({ status: 400 });
  });
});

describe("titles", () => {
  /** Beats so many different people by their concession. */
  async function beat(who: number, side: Side, opponents: number[]) {
    await cast(who, side).catch(() => {});
    for (const n of opponents) {
      const { id } = await open(who, n, side);
      await end(uid(n), id, "concede");
    }
  }

  it("rise with wins over different people on that day", async () => {
    expect([0, 1, 2, 3, 4, 9].map((n) => nextTitle(n))).toEqual([
      { wins: 1, title: "Troublemaker" }, { wins: 1, title: "Orator" }, { wins: 2, title: "Minister" }, { wins: 1, title: "Minister" }, null, null,
    ]);
    await crown(uid(99));
    await beat(1, "obey", [2]);
    expect(await me(1)).toMatchObject({ wins: 1, title: "Troublemaker", up: { wins: 1, title: "Orator" } });
    const topic = topicsFor(day())[0].id;
    const { id } = await open(1, 2, "obey", topic);
    await end(uid(2), id, "concede"); // the same person again
    expect((await me(1)).wins).toBe(1);
    await beat(1, "obey", [3]);
    expect((await me(1)).title).toBe("Orator");
    await beat(1, "obey", [4, 5]);
    expect(await me(1)).toMatchObject({ wins: 4, title: "Minister", up: null });
    expect((await getState(uid(1))).heir).toBeNull(); // no rebel has won
    t += DAY_MS;
    expect(await me(1)).toMatchObject({ wins: 0, title: "Citizen" });
  });

  it("make the leading rebel heir while someone rules", async () => {
    await reignOf1();
    await beat(2, "obey", [10, 11]);
    await beat(3, "rebel", [12]);
    expect((await me(2)).title).toBe("Orator");
    expect((await me(3)).title).toBe("Heir to the throne");
    expect((await getState(null)).heir).toEqual({ name: await nameOf(3), wins: 1, mine: false });
    expect((await persons([uid(1)]))(uid(1)).title).toBe("Ruler");
  });

  it("give the throne to the rebel who won the most, under a palace law", async () => {
    await reignOf1("obey"); // 2
    await beat(2, "obey", [10, 11, 12]);
    await beat(3, "rebel", [13]);
    await beat(4, "rebel", [14, 15]);
    for (const n of [5, 6, 7, 8, 9]) await cast(n, "rebel");
    const king = await nameOf(1);
    t += DAY_MS;
    const states = await Promise.all(Array.from({ length: 10 }, () => getState(uid(4))));
    for (const s of states) {
      expect(s.me).toMatchObject({ isRuler: true, title: "Ruler" });
      expect(s.ruler).toMatchObject({ day: 1, atStake: false, mustWrite: true });
      expect(s.law).toMatchObject({ text: palaceLaw(day()), by: null });
      expect(s.yesterday).toMatch(new RegExp(`${king} has fallen. You won 2 arguments, so you rule now.$`));
      expect(s.history[0]).toContain(`${s.me!.name} won 2 arguments and took over.`);
    }
    expect((await getState(uid(2))).yesterday).toMatch(/won 2 arguments and rules now\. You won 3 arguments\.$/);
  });

  it("settle ties by the judges' share, then by who was first", async () => {
    const rank = async () => (await ranking(day())).map((s) => s.uid);
    await judged(await finished(1, 2), 3, 1);
    t += 1000;
    await judged(await finished(3, 4), 4, 0);
    expect(await rank()).toEqual([uid(3), uid(1)]);
    t += 1000;
    await judged(await finished(5, 6), 4, 0);
    expect(await rank()).toEqual([uid(3), uid(5), uid(1)]);
    t += DAY_MS;
    expect(await isRuler(3)).toBe(true);
  });

  it("open the throne to every voter when the ruler sleeps, and to nobody when they stay", async () => {
    await crown(uid(1));
    t += DAY_MS;
    await beat(2, "obey", [10, 11]);
    await beat(3, "rebel", [12]);
    await beat(1, "obey", [13, 14, 15]); // the sleeper cannot follow themselves
    t += DAY_MS;
    expect(await isRuler(2)).toBe(true);
    await writeLaw(uid(2), "Still here.");
    await beat(5, "rebel", [10]);
    t += DAY_MS;
    expect(await isRuler(2)).toBe(true);
    expect((await getState(uid(5))).yesterday).toContain("You won 1 argument.");
  });

  it("ignore arguments that were hidden or deleted, and verdicts after midnight", async () => {
    const a = await finished(1, 2);
    await judged(a, 3, 0);
    const b = await finished(3, 4);
    await judged(b, 3, 0);
    const c = await finished(5, 6, "obey");
    await judged(c, 2, 1);
    const late = await finished(7, 8);
    await judged(late, 2, 0);
    for (const n of [20, 21, 22]) await report(uid(n), `rip${n}`, "fight", a);
    await remove("fight", b);
    expect((await ranking(day())).map((s) => s.uid)).toEqual([uid(5)]);
    t += DAY_MS;
    await judged(late, 5, 0); // the first thing that happens on the new day
    expect(await isRuler(5)).toBe(true);
  });
});

describe("news", () => {
  const since = async (who: number, at: number) => (await news(uid(who), at)).items;

  it("tells both what happened in their argument, with the other's name", async () => {
    await cast(1, "rebel");
    await cast(2, "obey");
    const { id } = await opening(1, "rebel");
    const start = t;
    t += 5000;
    await line(2, id, "No.");
    expect(await since(1, start)).toMatchObject([{ kind: "answer", fight: id, text: "No.", who: { name: await nameOf(2), title: "Citizen" } }]);
    expect(await since(2, start)).toEqual([]); // the opening line they answered
    for (const who of [1, 2, 1, 2]) {
      t += 5000;
      await line(who, id);
    }
    const over = t;
    expect((await since(1, over)).map((i) => i.kind)).toEqual(["answer", "judging"]);
    expect((await since(2, over)).map((i) => i.kind)).toEqual(["judging"]);
    t += 5000;
    await react(uid(9), "a", id, "🍅");
    await judged(id, 2, 1);
    const all = await since(1, t);
    expect(all).toMatchObject([
      { kind: "reaction", emoji: "🍅", who: { name: await nameOf(9) } },
      { kind: "result", result: { won: true, votes: 2, judged: 3 }, title: "Heir to the throne" },
    ]);
    expect((await since(2, t))[1]).toMatchObject({ kind: "result", result: { won: false, votes: 2, judged: 3 } });
    expect((await since(2, t))[1].title).toBeUndefined();
    expect(JSON.stringify(all)).not.toContain(uid(9));
    const later = t + 5000;
    t += 10_000;
    expect(await since(1, later)).toEqual([]);
    expect(await since(3, 0)).toEqual([]);
    await remove("fight", id);
    expect(await since(1, start)).toEqual([]);
    for (const bad of [null, "x", "-5", "1e99", "NaN"]) expect((await news(uid(1), bad)).now).toBe(t);
    expect(await news(null, start)).toEqual({ now: t, items: [], fresh: [] });
  });

  it("tells only the other one about a concession or a goodbye", async () => {
    const x = await open(1, 2);
    const y = await open(3, 4);
    t += 5000;
    const start = t;
    await end(uid(2), x.id, "concede");
    await end(uid(4), y.id, "leave");
    expect(await since(1, start)).toMatchObject([{ kind: "conceded", title: "Heir to the throne" }]);
    expect(await since(2, start)).toEqual([]);
    expect(await since(3, start)).toMatchObject([{ kind: "left" }]);
    expect(await since(4, start)).toEqual([]);
  });

  it("brings an argument that just ended to everyone else, until 5 have judged it", async () => {
    const start = t;
    const id = await finished(1, 2);
    const fresh = async (who: number) => (await news(uid(who), start)).fresh.map((f: FightView) => f.id);
    expect([await fresh(3), await fresh(1), await fresh(2)]).toEqual([[id], [], []]);
    await judge(uid(3), "a", id, "a");
    expect([await fresh(3), await fresh(4)]).toEqual([[], [id]]);
    await judged(id, 2, 2);
    expect(await fresh(4)).toEqual([]);
  });
});

describe("reports", () => {
  it("hide an argument after 3 citizens on 3 networks, and an admin can bring it back for good", async () => {
    const id = await finished(1, 2);
    await judged(id, 3, 0);
    for (const [who, ip] of [[3, "a"], [3, "b"], [3, "c"], [4, "a"], [5, "b"]] as const) await report(uid(who), ip, "fight", id);
    expect(await getFight(id, null)).not.toBeNull(); // 3 citizens, but on 2 networks
    expect(await nextFights(uid(3), [])).toEqual([]); // gone for who reported it
    expect((await news(uid(3), 1)).fresh).toEqual([]);
    expect((await me(1)).wins).toBe(1);
    await report(uid(6), "c", "fight", id);
    expect(await getFight(id, null)).toBeNull();
    expect((await me(1)).wins).toBe(0);
    await expect(judge(uid(7), "a", id, "a")).rejects.toMatchObject({ status: 404 });
    expect(await listReported()).toMatchObject([{ kind: "fight", id, reports: 4, networks: 3, status: "hidden", cleared: false, text: expect.stringContaining("Opening of 1. / Line of 2.") }]);

    await restore("fight", id);
    for (const n of [7, 8, 9]) await report(uid(n), `z${n}`, "fight", id);
    expect(await getFight(id, null)).not.toBeNull();
    expect((await me(1)).wins).toBe(1);
  });

  it("work on waiting lines, not on one's own, and an admin can delete for good", async () => {
    await cast(1, "obey");
    const { id } = await opening(1, "obey");
    await expect(report(uid(1), "a", "fight", id)).rejects.toMatchObject({ status: 403 });
    for (const n of [3, 4, 5]) await report(uid(n), `r${n}`, "fight", id);
    await cast(6, "rebel");
    expect(await match(uid(6), "law", "rebel")).toBeNull();
    expect((await getState(uid(1))).fights).toEqual([]);
    await remove("fight", id);
    expect(await listReported()).toEqual([]);
    await expect(restore("fight", id)).rejects.toMatchObject({ status: 404 });
    expect(JSON.stringify(await (await testDb()).db.collection("g_fights").find().toArray())).not.toContain("Opening");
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
});

describe("citizens", () => {
  it("get a name and face on their first action, and can re-roll and change them everywhere", async () => {
    expect((await getState(uid(1))).me).toBeNull();
    const id = await finished(1, 2);
    const before = await me(1);
    expect(FACES).toContain(before.face);
    const face = FACES.find((f) => f !== before.face)!;
    await changeMe(uid(1), "a", { face });
    await changeMe(uid(1), "a", { newName: true });
    const after = await me(1);
    expect(after).toMatchObject({ face });
    expect((await getFight(id, null))!.a).toMatchObject({ name: after.name, face });
    for (const bad of [{ face: "../secret" }, { face: 5 }, {}, { newName: "King Bob" }]) {
      await expect(changeMe(uid(1), "a", bad)).rejects.toMatchObject({ status: 400 });
    }
  });

  it("see what they have done", async () => {
    expect(await recordOf(uid(1))).toEqual({ days: 0, wins: 0, reigns: 0 });
    await judged(await finished(1, 2), 3, 0);
    t += DAY_MS;
    await getState(null);
    expect(await recordOf(uid(1))).toMatchObject({ wins: 1, reigns: 1 });
  });
});

describe("sharing and stats", () => {
  it("shares the question, never who is ahead", async () => {
    await reignOf1("rebel", "rebel", "obey");
    expect(shareToday(await getState(uid(2)))).toMatchObject({ text: "Today’s law in Memeostan: “Naps are mandatory.” Obey or rebel?", path: `/?d=${day()}` });
    expect(shareToday(await getState(uid(1))).text).toBe("I rule Memeostan today. My law: “Naps are mandatory.” Obey or rebel?");
    const id = await finished(2, 4);
    await judged(id, 3, 0);
    expect(shareFight((await getFight(id, uid(2)))!)).toEqual({
      text: `${await nameOf(2)} and ${await nameOf(4)} argue in Memeostan: “Naps are mandatory.” Who won?`, path: `/a/${id}`, id,
    });
  });

  it("counts visitors, voters, arguers, judges and shares per day", async () => {
    const visit = (ip: string) => gameRoute(new Request("http://x/api/game", { headers: { "x-forwarded-for": ip } }));
    await crown(uid(99)); // so that nobody below is drawn for an empty throne
    await visit("1.1.1.1");
    await cast(1, "obey");
    await cast(3, "obey");
    t += DAY_MS;
    await Promise.all([visit("1.1.1.1"), visit("1.1.1.1"), visit("2.2.2.2")]);
    const id = await finished(1, 2);
    await cast(3, "rebel");
    await judge(uid(3), "a", id, "a");
    for (const what of [id, id, undefined, undefined]) await recordShare("a", what);
    await expect(recordShare("a", "nope")).rejects.toMatchObject({ status: 404 });
    const days = await dailyStats();
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ day: day(), visitors: 2, voters: 3, returningVoters: 2, arguers: 2, judges: 1, shares: 2 });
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

  it("makes an httpOnly identity on the first vote, or the first verdict on a shared argument", async () => {
    const res = await send(voteRoute, { side: "rebel" }, from);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^mm_uid=[a-f0-9]{32}; .*HttpOnly; SameSite=Lax/);
    expect((await res.json()).state).toMatchObject({ me: { vote: "rebel" }, split: { rebel: 100 } });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const again = await send(voteRoute, { side: "rebel" }, { ...from, cookie });
    expect([again.status, again.headers.get("set-cookie")]).toEqual([409, null]);
    const first = await send(judgeRoute, { id: await finished(1, 2), pick: "a" }, from);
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
    const id = await finished(1, 2);
    await report(uid(3), "a", "fight", id);
    expect((await (await call({ op: "reported" }, "sesame")).json()).items).toMatchObject([{ id, status: "visible" }]);
    expect((await (await call({ op: "delete", kind: "fight", id }, "sesame")).json()).items).toEqual([]);
    expect((await call({ op: "restore", kind: "fight", id }, "sesame")).status).toBe(404);
    expect((await call({ op: "stats" }, "sesame")).status).toBe(200);
    delete process.env.ADMIN_KEY;
  });
});

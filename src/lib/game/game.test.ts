// Runs against a real MongoDB, only ever the memeostan_test database.
import { Binary } from "mongodb";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as judgeRoute } from "../../app/api/game/judge/route";
import { GET as gameRoute } from "../../app/api/game/route";
import { POST as voteRoute } from "../../app/api/game/vote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { shareLaw, shareToday } from "../../components/game/client";
import { connectToDatabase } from "../mongodb";
import { crown, deleteMeme, recordShare, vote, writeLaw } from "./actions";
import { FACES } from "./faces";
import { news } from "./feed";
import { FILLER, fillerFor, fillerId } from "./filler";
import { palaceLaw, parseLaw, PREPARED } from "./laws";
import { getMeme } from "./memes";
import { changeMe, recordOf } from "./players";
import { getReplies, reply } from "./replies";
import { listReported, remove, report, restore } from "./reports";
import { getLaw, judge, nextLaws, react, writeRival } from "./rivals";
import { liking, percent, verdict } from "./score";
import { dailyStats } from "./stats";
import { getState } from "./store";
import { DAY_MS, dayOf, setClock } from "./time";
import type { Side } from "./types";
import { hasSlur, isAbusive } from "./words";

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
  delete process.env.MEMEOSTAN_MIN_VOTES;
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

/** A citizen votes and writes a rival law; returns its id. */
async function rival(who: number, text = `Law number ${who}.`, side: Side = "obey") {
  await cast(who, side).catch(() => {});
  await writeRival(uid(who), `wip${who}`, text);
  return (await getState(uid(who))).myLaw!.id;
}
let stranger = 1000;
/** Fresh strangers judge a law: so many obey, so many rebel. */
async function judged(id: string, obey: number, rebel: number) {
  for (let i = 0; i < obey + rebel; i++) {
    const n = ++stranger;
    await judge(uid(n), `jip${n}`, id, i < obey ? "obey" : "rebel");
  }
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
  it("topples the ruler when rebels win; without a rival law it draws from all voters, both sides", async () => {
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
      expect((await getState(uid(who))).yesterday).toBe(`60% rebelled. ${king} has fallen. You rule now.`);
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
    expect((await getState(uid(2))).yesterday).toBe("0% rebelled. You rule now.");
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

  it("refuses them in laws of any kind and slurs in replies", async () => {
    const id = await rival(2);
    await expect(reply(uid(3), "a", id, "such a f4ggot")).rejects.toMatchObject({ status: 400 });
    await cast(4, "obey");
    await crown(uid(1));
    for (const text of ["Everyone is a chutiya.", "Say n i g g e r today.", "Fuck the goat."]) {
      await expect(writeLaw(uid(1), text)).rejects.toMatchObject({ status: 400 });
      await expect(writeRival(uid(4), "a", text)).rejects.toMatchObject({ status: 400 });
    }
    await writeLaw(uid(1), "Bring a pakki excuse.");
  });
});

describe("rival laws", () => {
  it("are one a day, after voting, never from the ruler, never twice the same", async () => {
    await expect(writeRival(uid(1), "a", "Naps for all.")).rejects.toMatchObject({ status: 403 });
    await cast(1, "obey");
    const both = await Promise.allSettled(["Naps for all.", "Two naps for all."].map((x) => writeRival(uid(1), "a", x)));
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const bad of ["ab", "x".repeat(121), { $ne: "" }]) await expect(writeRival(uid(1), "a", bad)).rejects.toMatchObject({ status: 400 });
    const { text } = (await getState(uid(1))).myLaw!;
    await cast(2, "obey");
    await expect(writeRival(uid(2), "b", text.toUpperCase())).rejects.toMatchObject({ status: 409 });
    await crown(uid(3));
    await cast(3, "obey");
    await expect(writeRival(uid(3), "c", "Mine too.")).rejects.toMatchObject({ status: 403 });
    t += DAY_MS;
    expect((await getState(uid(1))).myLaw).toBeNull();
    await rival(1, "A new day, a new law.");
  });

  it("are judged once per citizen, never by their writer, with real counts", async () => {
    const id = await rival(1);
    await expect(judge(uid(1), "a", id, "obey")).rejects.toMatchObject({ status: 403 });
    const twice = await Promise.allSettled([judge(uid(2), "a", id, "obey"), judge(uid(2), "b", id, "rebel")]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const bad of ["nope", "f".repeat(24), undefined, { $ne: null }]) {
      await expect(judge(uid(3), "a", bad, "obey")).rejects.toMatchObject({ status: 404 });
    }
    await expect(judge(uid(3), "a", id, "maybe")).rejects.toMatchObject({ status: 400 });
    await Promise.all(Array.from({ length: 8 }, (_, i) => judge(uid(10 + i), `n${i}`, id, i < 6 ? "obey" : "rebel")));
    const law = (await getState(uid(1))).myLaw!;
    expect(law.judged).toBe(9);
    const db = (await testDb()).db;
    expect(await db.collection("g_judgments").countDocuments({ lawId: id })).toBe(9);
    expect(await getLaw(id, uid(10))).toMatchObject({ side: "obey", judged: 9, mine: false });
    await reply(uid(10), "a", id, "Finally.");
    expect((await getState(uid(1))).myLaw!.replies).toBe(1);
  });

  it("take at most 30 judgments from one network", async () => {
    const id = await rival(1);
    const rush = await Promise.allSettled(Array.from({ length: 36 }, (_, i) => judge(uid(100 + i), "cafe", id, "obey")));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    expect((await getLaw(id, null))!.judged).toBe(30);
  });

  it("return the true count to whoever judges, also when others were faster", async () => {
    const id = await rival(1);
    await judged(id, 2, 1);
    expect(await judge(uid(9), "a", id, "rebel")).toMatchObject({ id, judged: 4, obey: 2, side: "rebel" });
  });

  it("tell a judge what others made of it, in numbers first and in percent from 10", () => {
    const say = (obey: number, rebel: number, side: Side, palace = false) => verdict({ judged: obey + rebel, obey, palace }, side);
    expect(say(1, 0, "obey")).toBe("First verdict on this law. Its writer will see it.");
    expect(say(0, 1, "rebel", true)).toBe("First verdict on this law.");
    expect(say(3, 1, "obey")).toBe("You and 2 of 3 others would obey.");
    expect(say(3, 1, "rebel")).toBe("You’re the only rebel so far.");
    expect(say(1, 1, "obey")).toBe("You’re the only one who would obey so far.");
    expect(say(0, 4, "rebel")).toBe("You and all 3 others rebelled.");
    expect(say(3, 3, "rebel")).toBe("Split right down the middle: 3 obey, 3 rebel.");
    expect(say(5, 5, "obey")).toBe("Split right down the middle.");
    expect(say(12, 0, "obey")).toBe("Everyone obeys this one.");
    expect(say(23, 2, "rebel")).toBe("You’re in the 8% who rebel.");
    expect(say(13, 12, "obey")).toBe("Nearly even: 52% would obey, like you.");
    expect(say(3, 17, "rebel")).toBe("85% rebel, like you.");
    for (let n = 1; n <= 30; n++) for (let o = 0; o <= n; o++) {
      if (o) expect(say(o, n - o, "obey")).not.toMatch(/NaN|undefined|\b0 of|-/);
      if (o < n) expect(say(o, n - o, "rebel")).not.toMatch(/NaN|undefined|\b0 of|-/);
    }
  });

  it("know their place in line for the throne, by the rule that decides it", async () => {
    const place = async (who: number) => (await getState(uid(who))).myLaw!.place;
    const good = await rival(1);
    const better = await rival(2);
    const hated = await rival(3);
    await judged(good, 2, 0);
    expect(await place(1)).toBeNull(); // too few verdicts
    await judged(good, 1, 0);
    await judged(better, 9, 0);
    await judged(hated, 0, 5);
    expect([await place(1), await place(2), await place(3)]).toEqual([2, 1, null]);
    await remove("law", better);
    expect(await place(1)).toBe(1);
    t += DAY_MS;
    expect(await isRuler(1)).toBe(true);
  });
});

describe("news", () => {
  const since = (who: number, at: number) => news(uid(who), at);

  it("tells a writer about verdicts, reactions and replies, without saying whose verdict it was", async () => {
    const id = await rival(1);
    t += 60_000;
    const start = t;
    expect((await since(1, start)).items).toEqual([]);
    t += 1000;
    await judge(uid(2), "a", id, "rebel");
    t += 10;
    await react(uid(2), "a", id, "🍅");
    t += 10;
    await reply(uid(2), "a", id, "No.");
    const { items, now } = await since(1, start);
    const law = { id, text: "Law number 1.", mine: true };
    expect(items).toMatchObject([
      { kind: "verdict", law, side: "rebel" },
      { kind: "reaction", law, emoji: "🍅", who: { name: await nameOf(2) } },
      { kind: "reply", law, text: "No.", who: { name: await nameOf(2) } },
    ]);
    expect(items[0].who).toBeUndefined();
    expect(JSON.stringify(items)).not.toContain(uid(2));
    expect(new Set(items.map((i) => i.id)).size).toBe(3);
    t += 10_000;
    expect((await since(1, now + 5000)).items).toEqual([]);
    expect((await since(3, start)).items).toEqual([]);
    for (const bad of [null, "x", "-5", "1e99", "NaN"]) expect((await news(uid(1), bad)).now).toBe(t);
    expect(await news(null, start)).toEqual({ now: t, items: [], fresh: [] });
  });

  it("tells those who replied what others answered after them, and nothing hidden", async () => {
    const id = await rival(1);
    const start = t;
    await reply(uid(2), "a", id, "Before.");
    t += 1000;
    await reply(uid(3), "b", id, "Mine.");
    t += 1000;
    const list = await reply(uid(4), "c", id, "After.");
    expect((await since(3, start)).items).toMatchObject([{ kind: "reply", text: "After.", law: { id, mine: false } }]);
    expect((await since(2, start)).items).toHaveLength(2);
    await remove("reply", list[2].id);
    expect((await since(3, start)).items).toEqual([]);
    await remove("law", id);
    expect((await since(2, start)).items).toEqual([]);
  });

  it("brings a new law to everyone else at once, until 5 have judged it", async () => {
    await rival(2, "Old news.");
    t += 60_000;
    const start = t;
    t += 100;
    const id = await rival(1);
    expect((await since(3, start)).fresh).toMatchObject([{ id, side: null }]);
    expect((await since(1, start)).fresh).toEqual([]); // their own
    expect((await nextLaws(uid(3), []))[0].id).toBe(id);
    await judge(uid(3), "a", id, "obey");
    expect((await since(3, start)).fresh).toEqual([]);
    await judged(id, 2, 2);
    expect((await since(4, start)).fresh).toEqual([]);
  });

  it("allows one changeable reaction to another citizen's law", async () => {
    const id = await rival(1);
    await react(uid(2), "a", id, "😂");
    await Promise.all(["👑", "👑", "👑"].map((e) => react(uid(2), "a", id, e)));
    expect((await getState(uid(1))).myLaw!.reactions).toEqual([{ name: await nameOf(2), emoji: "👑" }]);
    expect((await getLaw(id, uid(2)))!.reaction).toBe("👑");
    await expect(react(uid(1), "a", id, "👑")).rejects.toMatchObject({ status: 403 });
    for (const bad of ["💩", undefined, { $ne: "" }]) await expect(react(uid(2), "a", id, bad)).rejects.toMatchObject({ status: 400 });
    const palace = (await nextLaws(uid(2), [])).find((l) => l.palace)!;
    await expect(react(uid(2), "a", palace.id, "😂")).rejects.toMatchObject({ status: 404 });
    const rush = await Promise.allSettled(Array.from({ length: 70 }, (_, i) => react(uid(2), "a", id, i % 2 ? "😂" : "🍅")));
    expect(rush.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(56);
  });
});

describe("the stack", () => {
  const ids = async (who: number, skip: string[] = []) => (await nextLaws(uid(who), skip)).map((l) => l.id);

  it("mixes new laws with the most divisive ones and spreads palace laws between them", async () => {
    const even = await rival(1);
    const loved = await rival(2);
    await judged(even, 5, 5);
    await judged(loved, 10, 0);
    const older = await rival(6);
    t += 1000;
    const newest = await rival(7);
    const first = await nextLaws(uid(9), []);
    expect(first).toHaveLength(9);
    expect(first.map((l) => l.palace)).toEqual([false, false, true, false, false, true, true, true, true]);
    expect(first.filter((l) => !l.palace).map((l) => l.id)).toEqual([newest, even, older, loved]);
    expect(first[2]).toMatchObject({ name: "Palace", face: null });
    expect(first.every((l) => l.side === null && !l.mine)).toBe(true);
    expect(await ids(6)).not.toContain(older);

    const seen: string[] = [];
    for (let batch = await ids(9); batch.length; batch = await ids(9, seen.slice(-20))) {
      for (const id of batch) {
        await judge(uid(9), "a", id, "obey");
        seen.push(id);
      }
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(4 + 15);
    expect(await ids(9)).toEqual([]);
    expect(await nextLaws(null, [])).toEqual([]);
  });

  it("varies the order of equally divisive laws", async () => {
    for (let n = 1; n <= 6; n++) await judged(await rival(n), 3, 3);
    const orders = new Set<string>();
    for (let i = 0; i < 12; i++) orders.add((await ids(9)).slice(0, 6).join());
    expect(orders.size).toBeGreaterThan(1);
  });

  it("has enough clean palace laws, 15 a day, unlike the main list, that stay judged", async () => {
    expect(FILLER.length).toBeGreaterThanOrEqual(60);
    expect(new Set([...FILLER, ...PREPARED]).size).toBe(FILLER.length + PREPARED.length);
    for (const text of FILLER) {
      expect(parseLaw(text), text).toBe(text);
      expect(isAbusive(text), text).toBe(false);
    }
    const days = Array.from({ length: FILLER.length / 15 }, (_, i) => fillerFor(dayOf(MONDAY + i * DAY_MS)));
    expect(days.every((d) => d.length === 15)).toBe(true);
    expect(new Set(days.flat()).size).toBe(FILLER.length);

    const batches = await Promise.all(Array.from({ length: 8 }, () => ids(9)));
    expect(batches.every((b) => b.length === 9)).toBe(true);
    const id = fillerId(fillerFor(day())[0]);
    await judge(uid(9), "a", id, "obey");
    t += days.length * DAY_MS; // the same 15 come round
    const skip: string[] = [];
    for (let b = await ids(9); b.length; b = await ids(9, skip)) skip.push(...b);
    expect(skip).toHaveLength(14);
    expect(skip).not.toContain(id);
  });
});

describe("succession", () => {
  it("ranks by what is surely liked, not by the bare share", () => {
    expect(liking(40, 45)).toBeGreaterThan(liking(3, 3));
    expect(liking(45, 50)).toBeGreaterThan(liking(40, 50));
    expect(liking(0, 0)).toBe(0);
    expect(liking(0, 10)).toBeCloseTo(0);
  });

  it("gives the throne to the best liked law, which is the law from its writer's first day", async () => {
    await reignOf1("rebel", "rebel", "rebel");
    const few = await rival(10, "Three fans.", "rebel");
    t += 1000;
    const best = await rival(11, "Well liked.", "rebel");
    const early = await rival(12, "Not enough.", "rebel");
    await judged(few, 3, 0);
    await judged(best, 12, 1);
    await judged(early, 2, 0);
    const filler = fillerId(fillerFor(day())[0]);
    await nextLaws(uid(50), []);
    await judged(filler, 25, 0);
    t += DAY_MS;
    const states = await Promise.all(Array.from({ length: 10 }, () => getState(uid(11))));
    const king = await nameOf(1);
    for (const s of states) {
      expect(s.me!.isRuler).toBe(true);
      expect(s.law).toMatchObject({ text: "Well liked.", by: s.me!.name, face: s.me!.face, mine: true });
      expect(s.ruler).toMatchObject({ day: 1, atStake: true, mustWrite: true });
      expect(s.yesterday).toBe(`100% rebelled. ${king} has fallen. Your law won, so you rule now. 13 strangers judged your law: 92% would obey.`);
      expect(s.history[0]).toBe(`Rebels threw out ${king} with 100%. ${s.me!.name} had the best rival law and took over.`);
    }
    await expect(cast(11, "obey")).rejects.toMatchObject({ status: 403 });
    // At stake at once: rebels can end it the same day.
    for (const n of [2, 3, 4]) await cast(n, "rebel");
    await writeLaw(uid(11), "Unused.");
    t += DAY_MS;
    expect(await isRuler(11)).toBe(false);
  });

  it("settles a tie for the earliest law", async () => {
    const first = await rival(5, "First.");
    t += 1000;
    const second = await rival(4, "Second.");
    await judged(second, 4, 1);
    await judged(first, 4, 1);
    t += DAY_MS;
    expect((await getState(null)).law.text).toBe("First.");
  });

  it("works the same when the ruler falls asleep or the throne is empty, and not when they survive", async () => {
    await judged(await rival(2, "For the empty throne."), 3, 0);
    t += DAY_MS;
    expect((await getState(null)).law.text).toBe("For the empty throne.");
    await judged(await rival(3, "While you slept."), 3, 1);
    t += DAY_MS; // 2 wrote nothing
    expect(await isRuler(3)).toBe(true);
    await writeLaw(uid(3), "Still here.");
    await judged(await rival(4, "Good but unlucky."), 9, 0);
    t += DAY_MS;
    expect((await getState(null)).law.text).toBe("Still here.");
  });

  it("never picks the fallen ruler, an unloved law, or one that is hidden or deleted", async () => {
    await crown(uid(1));
    t += DAY_MS;
    await cast(1, "obey");
    const { db } = await testDb(); // the ruler has no way to write one, so it is put there
    await db.collection("g_rivals").insertOne({ uid: uid(1), text: "By the ruler.", at: t, day: day(), key: "x", judged: 20, obey: 20 });
    await judged(await rival(2, "Hated."), 0, 9);
    const hidden = await rival(3, "Hidden.");
    const deleted = await rival(4, "Deleted.");
    await judged(hidden, 9, 0);
    await judged(deleted, 9, 0);
    for (const n of [5, 6, 7]) await report(uid(n), `rip${n}`, "law", hidden);
    await remove("law", deleted);
    t += DAY_MS;
    const state = await getState(null);
    expect(state.law.by).toBeNull();
    expect(state.history[0]).toContain("was drawn from the voters");
    expect(await isRuler(1)).toBe(false);
  });
});

describe("replies", () => {
  it("are short, public, named and limited", async () => {
    const id = await rival(1);
    for (const bad of ["", "  ", "x".repeat(141), { $ne: "" }]) await expect(reply(uid(2), "a", id, bad)).rejects.toMatchObject({ status: 400 });
    await expect(reply(uid(2), "a", "f".repeat(24), "hi")).rejects.toMatchObject({ status: 404 });
    t += 1000;
    await reply(uid(2), "a", id, "x".repeat(140));
    t += 1000;
    const list = await reply(uid(1), "b", id, "Thank you.");
    expect(list.map((r) => [r.text.length, r.mine])).toEqual([[140, false], [10, true]]);
    expect(list[0]).toMatchObject({ name: await nameOf(2), face: expect.any(String) });
    expect((await getReplies(id, null)).every((r) => !r.mine)).toBe(true);
    expect(JSON.stringify(list)).not.toContain(uid(2));
    const burst = await Promise.allSettled(Array.from({ length: 8 }, () => reply(uid(2), "a", id, "again")));
    expect(burst.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    t += 10 * 60_000 + 1;
    await reply(uid(2), "a", id, "Later.");
  });
});

describe("reports", () => {
  it("hide a law after 3 citizens on 3 networks, and an admin can bring it back for good", async () => {
    const id = await rival(1);
    await expect(report(uid(1), "a", "law", id)).rejects.toMatchObject({ status: 403 });
    for (const [who, ip] of [[2, "a"], [2, "b"], [2, "c"], [3, "a"], [4, "b"]] as const) await report(uid(who), ip, "law", id);
    expect(await getLaw(id, null)).not.toBeNull(); // 3 citizens, but on 2 networks
    expect((await nextLaws(uid(2), [])).map((l) => l.id)).not.toContain(id); // gone for who reported it
    await report(uid(5), "c", "law", id);
    expect(await getLaw(id, null)).toBeNull();
    await expect(judge(uid(6), "a", id, "obey")).rejects.toMatchObject({ status: 404 });
    await expect(getReplies(id, null)).rejects.toMatchObject({ status: 404 });
    expect((await getState(uid(1))).myLaw!.hidden).toBe(true);
    expect(await listReported()).toEqual([{ kind: "law", id, text: "Law number 1.", reports: 4, networks: 3, status: "hidden", cleared: false }]);

    await restore("law", id);
    for (const n of [7, 8, 9]) await report(uid(n), `z${n}`, "law", id);
    expect(await getLaw(id, null)).not.toBeNull();
  });

  it("hide replies too, and never touch palace laws", async () => {
    const id = await rival(1);
    const [{ id: r }] = await reply(uid(2), "a", id, "rude");
    for (const n of [3, 4, 5]) await report(uid(n), `r${n}`, "reply", r);
    expect(await getReplies(id, null)).toEqual([]);
    expect((await getLaw(id, null))!.replies).toBe(0);
    await restore("reply", r);
    expect(await getReplies(id, null)).toHaveLength(1);
    await remove("reply", r);
    expect(await getReplies(id, null)).toEqual([]);
    expect(await listReported()).toEqual([]);

    const [palace] = (await nextLaws(uid(9), [])).filter((l) => l.palace);
    await expect(report(uid(3), "a", "law", palace.id)).rejects.toMatchObject({ status: 404 });
    await expect(report(uid(3), "a", "today", day())).rejects.toMatchObject({ status: 404 });
    for (const [kind, what] of [["meme", id], ["law", { $ne: "" }]]) {
      await expect(report(uid(3), "a", kind, what)).rejects.toMatchObject({ status: 400 });
    }
  });

  it("flag the law in force instead of hiding it, also through its own page", async () => {
    const id = await rival(2, "From the stack.");
    await judged(id, 5, 0);
    t += DAY_MS;
    await report(uid(5), "a", "today", day());
    await report(uid(6), "b", "law", id);
    await report(uid(7), "c", "law", id);
    const state = await getState(null);
    expect(state.law.text).toBe("From the stack.");
    expect(await getLaw(id, null)).not.toBeNull();
    expect(await listReported()).toMatchObject([{ kind: "today", id: day(), status: "flagged", reports: 3 }]);
    await remove("today", day());
    expect((await getState(null)).law).toMatchObject({ text: palaceLaw(day()), by: null });
    expect((await getState(null)).ruler!.atStake).toBe(false);
    expect(await getLaw(id, null)).toBeNull();
    expect(await listReported()).toEqual([]);
  });

  it("leave a deleted law gone, with no second try that day", async () => {
    const id = await rival(1);
    await remove("law", id);
    await expect(restore("law", id)).rejects.toMatchObject({ status: 404 });
    await expect(writeRival(uid(1), "a", "Again.")).rejects.toMatchObject({ status: 409 });
    expect((await getState(uid(1))).myLaw).toMatchObject({ hidden: true, text: "" });
  });
});

describe("citizens", () => {
  it("get a name and face on their first action, and can re-roll and change them everywhere", async () => {
    expect((await getState(uid(1))).me).toBeNull();
    const id = await rival(1);
    const before = (await getState(uid(1))).me!;
    expect(FACES).toContain(before.face);
    const face = FACES.find((f) => f !== before.face)!;
    await changeMe(uid(1), "a", { face });
    await changeMe(uid(1), "a", { newName: true });
    const after = (await getState(uid(1))).me!;
    expect(after).toMatchObject({ face });
    expect(await getLaw(id, null)).toMatchObject({ name: after.name, face });
    for (const bad of [{ face: "../secret" }, { face: 5 }, {}, { newName: "King Bob" }]) {
      await expect(changeMe(uid(1), "a", bad)).rejects.toMatchObject({ status: 400 });
    }
  });

  it("see what they have done", async () => {
    expect(await recordOf(uid(1))).toEqual({ days: 0, laws: 0, reigns: 0 });
    await judged(await rival(1), 3, 0);
    t += DAY_MS;
    await getState(null);
    await writeLaw(uid(1), "Second law.");
    t += DAY_MS;
    await getState(null);
    expect(await recordOf(uid(1))).toEqual({ days: 3, laws: 2, reigns: 1 });
  });
});

describe("sharing and stats", () => {
  it("shares the law and the question, never the split", async () => {
    await reignOf1("rebel", "rebel", "obey");
    expect(shareToday(await getState(uid(2)))).toMatchObject({ text: "Today’s law in Memeostan: “Naps are mandatory.” Obey or rebel?", path: `/?d=${day()}` });
    expect(shareToday(await getState(uid(1))).text).toBe("I rule Memeostan today. My law: “Naps are mandatory.” Obey or rebel?");
    const id = await rival(2, "Socks are optional.");
    expect(shareLaw((await getLaw(id, uid(2)))!)).toEqual({ text: "My law for Memeostan: “Socks are optional.” Obey or rebel?", path: `/l/${id}`, lawId: id });
  });

  it("counts visitors, voters, judges, writers, repliers and shares per day", async () => {
    const visit = (ip: string) => gameRoute(new Request("http://x/api/game", { headers: { "x-forwarded-for": ip } }));
    await crown(uid(99)); // so that nobody below is drawn for an empty throne
    await visit("1.1.1.1");
    await cast(1, "obey");
    await cast(3, "obey");
    t += DAY_MS;
    await Promise.all([visit("1.1.1.1"), visit("1.1.1.1"), visit("2.2.2.2")]);
    const id = await rival(1);
    await cast(2, "obey");
    await cast(3, "rebel");
    await judge(uid(2), "a", id, "obey");
    await judge(uid(2), "a", fillerId(fillerFor(day())[0]), "obey").catch(() => {});
    await reply(uid(2), "a", id, "Yes.");
    for (const what of [id, id, undefined, undefined]) await recordShare("a", what);
    await expect(recordShare("a", "nope")).rejects.toMatchObject({ status: 404 });
    const days = await dailyStats();
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ day: day(), visitors: 2, voters: 3, returningVoters: 2, judges: 1, writers: 1, repliers: 1, shares: 2 });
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

  it("makes an httpOnly identity on the first vote, or the first judgment on a shared law", async () => {
    const res = await send(voteRoute, { side: "rebel" }, from);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^mm_uid=[a-f0-9]{32}; .*HttpOnly; SameSite=Lax/);
    expect((await res.json()).state).toMatchObject({ me: { vote: "rebel" }, split: { rebel: 100 } });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const again = await send(voteRoute, { side: "rebel" }, { ...from, cookie });
    expect([again.status, again.headers.get("set-cookie")]).toEqual([409, null]);
    const first = await send(judgeRoute, { lawId: await rival(1), side: "obey" }, from);
    expect(first.headers.get("set-cookie")).toMatch(/^mm_uid=/);
  });

  it("refuses cross-site writes, oversized and malformed bodies", async () => {
    for (const h of [{ origin: "https://evil.test" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      expect((await send(voteRoute, { side: "obey" }, h)).status).toBe(403);
    }
    expect((await send(voteRoute, "x".repeat(5000))).status).toBe(413);
    expect((await send(voteRoute, "{}", { "content-type": "text/plain" })).status).toBe(415);
    expect((await send(voteRoute, "null")).status).toBe(400);
    expect((await send(judgeRoute, { lawId: { $ne: null }, side: "obey" })).status).toBe(404);
  });

  it("disables admin without a key and checks it with one", async () => {
    const call = (body: object, key: string) => send(adminRoute, body, { "x-admin-key": key });
    delete process.env.ADMIN_KEY;
    expect((await call({ op: "crown" }, "")).status).toBe(404);
    process.env.ADMIN_KEY = "sesame";
    expect((await call({ op: "crown" }, "wrong")).status).toBe(403);
    expect((await (await call({ op: "crown" }, "sesame")).json()).state.me.isRuler).toBe(true);
    const id = await rival(1);
    await report(uid(2), "a", "law", id);
    expect((await (await call({ op: "reported" }, "sesame")).json()).items).toMatchObject([{ id, status: "visible" }]);
    expect((await (await call({ op: "delete", kind: "law", id }, "sesame")).json()).items).toEqual([]);
    expect((await call({ op: "restore", kind: "law", id }, "sesame")).status).toBe(404);
    expect((await call({ op: "stats" }, "sesame")).status).toBe(200);
    delete process.env.ADMIN_KEY;
  });
});

// Runs against a real MongoDB, only ever the memeostan_test database.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as postRoute } from "../../app/api/game/post/route";
import { POST as upvoteRoute } from "../../app/api/game/upvote/route";
import { POST as voteRoute } from "../../app/api/game/vote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { connectToDatabase } from "../mongodb";
import { createPost, crown, deleteMeme, recordShare, seed, upvote, vote, writeLaw } from "./actions";
import { palaceLaw, parseLaw, PREPARED } from "./laws";
import { getMeme, getMemeImage, getState } from "./store";
import { hasSlur, isAbusive } from "./words";
import { LINES, linesFor } from "./officials";
import { lawLabel, shareOf } from "../../components/game/client";
import { GET as gameRoute } from "../../app/api/game/route";
import { dailyStats } from "./stats";
import { percent } from "./throne";
import { DAY_MS, dayOf, setClock } from "./time";
import type { Side } from "./types";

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
let seq = 0;
/** Posting needs a vote first. */
const post = async (who: number, caption = `meme number ${++seq}`, side: Side = "obey") => {
  await cast(who, side).catch(() => {});
  return (await createPost(uid(who), `ip${who}-${++seq}`, { caption })).meme;
};
const cast = (who: number, side: Side, ip = `vip${who}`) => vote(uid(who), ip, side);
const up = (who: number, id: string) => upvote(uid(who), `vip${who}`, id);
const nameOf = async (who: number) => (await getState(uid(who))).me!.name;
const ruler = async () => (await getState(null)).ruler;
const isRuler = async (who: number) => !!(await getState(uid(who))).me?.isRuler;
const day = () => dayOf(t);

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
    expect((await getState(null)).law).toEqual({ day: day(), text: state.nextLaw, by: state.me!.name });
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

  it("allows 5 votes a day per IP, for friends voting together too", async () => {
    const five = await Promise.allSettled([1, 2, 3, 4, 5].map((n) => cast(n, "obey", "wifi")));
    expect(five.every((r) => r.status === "fulfilled")).toBe(true);
    await expect(cast(6, "obey", "wifi")).rejects.toMatchObject({ status: 429 });
    await expect(cast(1, "obey", "wifi")).rejects.toMatchObject({ status: 409 });
    const rush = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => cast(20 + i, "rebel", "cafe")));
    expect(rush.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    await cast(6, "obey", "other");
    t += DAY_MS;
    await cast(7, "obey", "wifi");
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
    await upvote(uid(9), "x", (await post(2)).id); // a known player who has not voted
    const fresh = await getState(uid(9));
    expect(fresh.me).toMatchObject({ vote: null, inDraw: false });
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

  it("puts every voter in the draw whenever the throne can change hands, and says so on both sides", async () => {
    const drawn = async (who: number, side: Side) => (await cast(who, side)).state.me!.inDraw;
    expect([await drawn(2, "obey"), await drawn(3, "rebel")]).toEqual([true, true]); // empty throne
    await crown(uid(1));
    expect((await getState(uid(2))).me!.inDraw).toBe(false); // crowned today: cannot fall tonight
    await writeLaw(uid(1), "Naps are mandatory.");
    t += DAY_MS;
    await getState(null);
    expect([await drawn(2, "obey"), await drawn(3, "rebel")]).toEqual([true, true]); // at stake
  });
});

describe("day end", () => {
  it("topples the ruler when rebels win, and draws from all voters, both sides", async () => {
    const winners = new Set<Side>();
    for (let round = 0; round < 25 && winners.size < 2; round++) {
      const { db } = await testDb();
      for (const c of await db.collections()) await c.deleteMany({});
      await reignOf1("rebel", "rebel", "rebel", "obey", "obey");
      const king = await nameOf(1);
      expect(await ruler()).toMatchObject({ name: king, day: 2, atStake: true });
      t += DAY_MS;
      const state = await getState(null);
      expect(state.ruler).toMatchObject({ day: 1, atStake: false, mustWrite: true });
      expect(state.law).toEqual({ day: day(), text: palaceLaw(day()), by: null });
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
      const { db } = await testDb();
      for (const c of await db.collections()) await c.deleteMany({});
      await upvote(uid(9), "x", (await post(8)).id); // someone who has been here before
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
    expect((await cast(3, "obey")).state.me!.inDraw).toBe(true);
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
      expect(s.law).toEqual({ day: day(), text: palaceLaw(day()), by: null });
      expect(s.yesterday).toBeNull();
      expect(s.history[0]).toContain("fell asleep");
    }
    await cast(5, "obey");
    t += DAY_MS;
    expect(await isRuler(5)).toBe(true);
  });

  it("ignores memes and upvotes", async () => {
    await reignOf1("obey", "obey");
    const rebel = await post(4, "down with naps", "rebel");
    for (const n of [5, 6, 7, 8]) await up(n, rebel.id);
    await writeLaw(uid(1), "Naps are still mandatory.");
    t += DAY_MS;
    expect(await isRuler(1)).toBe(true);
  });

  it("lets an admin crown a player during the day, keeping the law and votes", async () => {
    await reignOf1("rebel", "rebel", "rebel");
    await writeLaw(uid(1), "Unused.");
    await crown(uid(9));
    const state = await getState(uid(9));
    expect(state.law.text).toBe("Naps are mandatory.");
    expect(state.ruler).toMatchObject({ day: 1, atStake: false, mustWrite: false });
    expect(state.me).toMatchObject({ isRuler: true, wroteLaw: false });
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
      expect(s.ruler).toEqual({ name: "Old Ruler 1", day: 4, atStake: false, mustWrite: false });
      expect(s.law).toEqual({ day: day(), text: palaceLaw(day()), by: null });
      expect(s.me!.isRuler).toBe(true);
    }
    for (const n of [2, 3, 4]) await cast(n, "rebel");
    expect((await getState(uid(2))).me!.inDraw).toBe(false);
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
    expect(state.law).toEqual({ day: "2027-01-04", text: "Old law.", by: "Old Ruler 1" });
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

  it("still opens old memes and upvotes", async () => {
    const id = "a".repeat(24);
    await insert("g_memes", {
      _id: id, uid: uid(3), author: "Old Goat 11", caption: "hi", captionKey: "hi", week, createdAt: t - 1000, upvotes: 1, crownVotes: 1,
      verdict: "GUILTY", law: 'Every meme must mention "potato".', lawKind: "require_word", reignId: `${week}:1`, hasImage: false, point: true,
    });
    await insert("g_votes", { memeId: id, uid: uid(4), ip: "q", createdAt: t });
    expect(await getMeme(id, uid(4))).toMatchObject({ side: "rebel", voted: true, upvotes: 1, law: 'Every meme must mention "potato".' });
    expect((await getState(null)).memes.map((m) => m.id)).toContain(id);
    await up(5, id);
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

  it("refuses them in captions and laws", async () => {
    await expect(createPost(uid(1), "a", { caption: "such a f4ggot" })).rejects.toMatchObject({ status: 400 });
    await crown(uid(1));
    for (const text of ["Everyone is a chutiya.", "Say n i g g e r today.", "Fuck the goat."]) {
      await expect(writeLaw(uid(1), text)).rejects.toMatchObject({ status: 400 });
    }
    await writeLaw(uid(1), "Bring a pakki excuse.");
  });
});

describe("sharing and stats", () => {
  it("shares the law and the question, never the split", async () => {
    await reignOf1("rebel", "rebel", "obey");
    const state = await getState(uid(2));
    expect(shareOf(state)).toEqual({ text: "Today’s law of the internet: “Naps are mandatory.” Obey or rebel?", path: `/?d=${day()}` });
    expect(shareOf(await getState(uid(1))).text).toBe("I rule the internet today. My law: “Naps are mandatory.” Obey or rebel?");
    const meme = await post(2, "no");
    expect(shareOf(meme).text).toBe("The law: “Naps are mandatory.” I rebelled. Obey or rebel?");
    expect(shareOf((await getMeme(meme.id))!).text).toContain(`${meme.author} rebelled.`);
  });

  it("labels memes from earlier laws", async () => {
    const meme = await post(1);
    const label = async () => {
      const { law, now } = await getState(null);
      return lawLabel(meme, law.text, now).label;
    };
    expect(await label()).toBe("Law");
    expect(lawLabel(meme, "Something else.", t).label).toBe("Earlier law");
    t += DAY_MS;
    expect(await label()).toBe("Yesterday’s law");
    t += DAY_MS;
    expect(await label()).toBe("Earlier law");
  });

  it("counts visitors, voters, posters, the returning ones and shares per day", async () => {
    const visit = (ip: string) => gameRoute(new Request("http://x/api/game", { headers: { "x-forwarded-for": ip } }));
    await visit("1.1.1.1");
    await post(1);
    await cast(3, "obey");
    t += DAY_MS;
    await Promise.all([visit("1.1.1.1"), visit("1.1.1.1"), visit("2.2.2.2")]);
    const meme = await post(1);
    await post(1);
    await post(2);
    await cast(3, "rebel");
    for (const id of [meme.id, meme.id, undefined, undefined]) await recordShare("a", id);
    await expect(recordShare("a", "nope")).rejects.toMatchObject({ status: 404 });
    const days = await dailyStats();
    expect(days).toHaveLength(14);
    expect(days[0]).toMatchObject({ visitors: 2, voters: 3, returningVoters: 2, posters: 2, returningPosters: 1, shares: 2 });
    expect(days[1]).toMatchObject({ visitors: 1, voters: 2, returningVoters: 0, posters: 1, returningPosters: 0, shares: 0 });
  });
});

describe("official memes", () => {
  const png = Buffer.from("89504e470d0a1a0a0000", "hex");

  it("are labelled, and never vote or count", async () => {
    const { meme } = await seed("Royal Goat", "rebel", { caption: "boo", image: png });
    expect(meme).toMatchObject({ official: true, author: "Royal Goat", side: "rebel", mine: false });
    await up(2, meme.id);
    await recordShare("a", meme.id);
    expect((await dailyStats())[0]).toMatchObject({ voters: 0, posters: 0, shares: 0 });
    t += DAY_MS;
    expect(await ruler()).toBeNull();
    await deleteMeme(null, meme.id);
    expect(await getMeme(meme.id)).toBeNull();
  });

  it("need the admin key", async () => {
    process.env.ADMIN_KEY = "sesame";
    const body = new FormData();
    body.set("op", "seed");
    body.set("name", "Tax Pigeon");
    body.set("caption", "mine now");
    body.set("image", new Blob([png]), "a.png");
    const call = (key: string) =>
      adminRoute(new Request("http://x/api/admin", { method: "POST", body, headers: { "x-admin-key": key } }));
    expect((await call("wrong")).status).toBe(403);
    expect((await (await call("sesame")).json()).meme.official).toBe(true);
    delete process.env.ADMIN_KEY;
  });
});

describe("posting limits", () => {
  it("needs a vote first and takes its side; the ruler defends their own law", async () => {
    await expect(createPost(uid(1), "a", { caption: "x" })).rejects.toMatchObject({ status: 403 });
    expect((await post(2, "no", "rebel")).side).toBe("rebel");
    await reignOf1();
    expect((await createPost(uid(1), "a", { caption: "mine" })).meme).toMatchObject({ side: "obey", law: "Naps are mandatory." });
    await expect(createPost(uid(2), "a", { caption: "y" })).rejects.toMatchObject({ status: 403 }); // voted yesterday
  });

  it("refuses bad captions and images", async () => {
    for (const c of ["", "  ​ ", "x".repeat(201), { $gt: "" }]) {
      await expect(createPost(uid(1), "a", { caption: c })).rejects.toMatchObject({ status: 400 });
    }
    await expect(createPost(uid(1), "a", { caption: "x", image: Buffer.from("<svg/>") })).rejects.toMatchObject({ status: 400 });
    await expect(createPost(uid(1), "a", { caption: "x", image: Buffer.alloc(300 * 1024 + 1) })).rejects.toMatchObject({ status: 413 });
  });

  it("stores, serves and deletes a picture", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000", "hex");
    await cast(1, "obey");
    const { meme } = await createPost(uid(1), "a", { caption: "look", image: png });
    expect(meme.imageUrl).toBe(`/api/meme/${meme.id}/image`);
    expect(await getMemeImage(meme.id)).toEqual({ data: png, type: "image/png" });
    const res = await imageRoute(new Request("http://x"), { params: Promise.resolve({ id: meme.id }) });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    await up(2, meme.id);
    await deleteMeme(null, meme.id);
    expect(await getMeme(meme.id)).toBeNull();
    expect(await getMemeImage(meme.id)).toBeNull();
    expect(await (await testDb()).db.collection("g_votes").countDocuments()).toBe(0);
  });

  it("allows 5 posts per 10 minutes per IP, even all at once", async () => {
    for (let n = 0; n < 12; n++) await cast(n, "obey");
    const all = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => createPost(uid(i), "same", { caption: `burst ${i}` })));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    await expect(createPost(uid(1), "same", { caption: "later" })).rejects.toMatchObject({ status: 429 });
    t += 10 * 60_000 + 1;
    await createPost(uid(1), "same", { caption: "later" });
  });

  it("refuses a duplicate caption within the week only", async () => {
    const all = await Promise.allSettled([1, 2, 3, 4].map((n) => post(n, "Same Joke!")));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(post(5, "same  jóke")).rejects.toMatchObject({ status: 409 });
    t += WEEK;
    await post(5, "same joke");
  });

});

describe("upvotes", () => {
  it("counts once per browser and per IP, never your own", async () => {
    const meme = await post(1);
    await expect(upvote(uid(1), "other", meme.id)).rejects.toMatchObject({ status: 403 });
    const all = await Promise.allSettled([
      upvote(uid(2), "a", meme.id),
      upvote(uid(2), "a", meme.id),
      upvote(uid(2), "b", meme.id),
      upvote(uid(3), "a", meme.id),
    ]);
    const counted = all.filter((r) => r.status === "fulfilled").length;
    expect((await getMeme(meme.id))!.upvotes).toBe(counted);
    expect(counted).toBeLessThanOrEqual(2);
    await expect(upvote(uid(2), "z", meme.id)).rejects.toMatchObject({ status: 409 });
    for (const bad of ["nope", { $ne: null }, undefined]) {
      await expect(upvote(uid(4), "q", bad)).rejects.toMatchObject({ status: 404 });
    }
    expect((await getState(uid(2))).memes[0].voted).toBe(true);
  });
});

describe("daily official memes", () => {
  const officials = async () => (await getState(null)).memes.filter((m) => m.official);

  it("has safe lines, both sides every day, different on consecutive days", () => {
    const all = LINES.flat();
    expect(all.length).toBeGreaterThanOrEqual(30);
    expect(new Set(all.map((l) => l[2])).size).toBe(all.length);
    for (const day of LINES) {
      expect(new Set(day.map((l) => l[0])).size).toBe(3);
      expect(new Set(day.map((l) => l[1])).size).toBe(2);
    }
    for (const [, , caption] of all) {
      expect(isAbusive(caption), caption).toBe(false);
      expect(caption.length).toBeLessThanOrEqual(200);
    }
    expect(linesFor("2027-01-04")).not.toBe(linesFor("2027-01-05"));
  });

  it("posts 3 once, even on concurrent first reads, with pictures from the database", async () => {
    const states = await Promise.all(Array.from({ length: 10 }, () => getState(null)));
    const posted = await officials();
    expect(posted).toHaveLength(3);
    expect(new Set(posted.map((m) => m.side)).size).toBe(2);
    expect(states.every((s) => s.memes.length === 3)).toBe(true);
    expect((await getMemeImage(posted[0].id))!.data.length).toBeGreaterThan(10_000);
    expect((await (await testDb()).db.collection("g_memes").countDocuments())).toBe(3);
    expect((await dailyStats())[0].posters).toBe(0);
  });

  it("does not re-add deleted ones, and posts new ones the next day and after a week", async () => {
    const first = await officials();
    for (const m of first) await deleteMeme(null, m.id);
    expect(await officials()).toHaveLength(0);
    let before = first;
    for (let day = 1; day <= 13; day++) {
      t += DAY_MS;
      const today = await officials();
      expect(today, `day ${day}`).toHaveLength(3);
      expect(today.map((m) => m.caption)).not.toEqual(before.map((m) => m.caption));
      before = today;
    }
  });

  it("leaves a day with hand-posted official memes alone, and a user may copy a line", async () => {
    const [, , line] = linesFor("2027-01-04")[0];
    const db = (await testDb()).db;
    await seed("Royal Goat", "obey", { caption: "by hand" });
    await db.collection("g_daily").deleteMany({});
    await db.collection("g_memes").deleteMany({ caption: { $ne: "by hand" } });
    expect((await officials()).map((m) => m.caption)).toEqual(["by hand"]);
    await post(2, line);
  });

  it("never breaks the page when posting them fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const cwd = vi.spyOn(process, "cwd").mockReturnValue("/nowhere");
    expect((await getState(null)).memes).toEqual([]);
    cwd.mockRestore();
    log.mockRestore();
    expect(await officials()).toHaveLength(3);
  });
});

describe("routes", () => {
  const url = "http://memeostan.test/api";
  const form = (text: string, extra: Record<string, string> = {}) => {
    const body = new FormData();
    body.set("caption", text);
    return new Request(url, { method: "POST", body, headers: { host: "memeostan.test", ...extra } });
  };

  it("makes an httpOnly identity on the first vote", async () => {
    const tap = (extra: Record<string, string>) =>
      voteRoute(new Request(url, { method: "POST", body: '{"side":"rebel"}', headers: { host: "memeostan.test", "content-type": "application/json", ...extra } }));
    const from = { origin: "http://memeostan.test", "x-forwarded-for": "6.6.6.6, 1.2.3.4" };
    const res = await tap(from);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^mm_uid=[a-f0-9]{32}; .*HttpOnly; SameSite=Lax/);
    expect((await res.json()).state).toMatchObject({ me: { vote: "rebel" }, split: { rebel: 100 } });
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const again = await tap({ ...from, cookie });
    expect([again.status, again.headers.get("set-cookie")]).toEqual([409, null]);
    const meme = await (await postRoute(form("hello", { ...from, cookie }))).json();
    expect(meme.meme).toMatchObject({ mine: true, side: "rebel" });
    expect((await tap({ origin: "https://evil.test" })).status).toBe(403);
  });

  it("refuses cross-site writes and oversized bodies", async () => {
    for (const h of [{ origin: "https://evil.test" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }] as Record<string, string>[]) {
      expect((await postRoute(form("x", h))).status).toBe(403);
    }
    expect((await postRoute(form("x".repeat(400_000)))).status).toBe(413);
    const json = (body: string, type = "application/json") =>
      upvoteRoute(new Request(url, { method: "POST", body, headers: { "content-type": type } }));
    expect((await json("x".repeat(5000))).status).toBe(413);
    expect((await json("{}", "text/plain")).status).toBe(415);
    expect((await json("null")).status).toBe(400);
    expect((await json('{"memeId":{"$ne":null}}')).status).toBe(404);
    expect((await getState(null)).memes.filter((m) => !m.official)).toHaveLength(0);
  });

  it("disables admin without a key and checks it with one", async () => {
    const call = (key: string) =>
      adminRoute(new Request(url, { method: "POST", body: '{"op":"crown"}', headers: { "content-type": "application/json", "x-admin-key": key } }));
    delete process.env.ADMIN_KEY;
    expect((await call("")).status).toBe(404);
    process.env.ADMIN_KEY = "sesame";
    expect((await call("wrong")).status).toBe(403);
    const res = await call("sesame");
    expect((await res.json()).state.me.isRuler).toBe(true);
    delete process.env.ADMIN_KEY;
  });
});

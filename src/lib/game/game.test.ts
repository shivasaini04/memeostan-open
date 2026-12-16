// Runs against a real MongoDB, only ever the memeostan_test database.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as postRoute } from "../../app/api/game/post/route";
import { POST as upvoteRoute } from "../../app/api/game/upvote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { connectToDatabase } from "../mongodb";
import { crown, createPost, recordShare, seed, decree, deleteMeme, upvote } from "./actions";
import { palaceLaw, parseDecree, PREPARED } from "./laws";
import { getMeme, getMemeImage, getState } from "./store";
import { hasSlur, isAbusive } from "./words";
import { LINES, linesFor } from "./officials";
import { decreeLabel, shareText } from "../../components/game/client";
import { GET as gameRoute } from "../../app/api/game/route";
import { dailyStats } from "./stats";
import { DAY_MS, setClock } from "./time";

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
  delete process.env.MEMEOSTAN_REVOLT_VOTES;
});
afterAll(async () => {
  setClock();
  const { db, client } = await testDb();
  await db.dropDatabase();
  await client.close();
});

const uid = (n: number) => n.toString(16).padStart(32, "0");
let seq = 0;
const post = async (who: number, caption = `meme number ${++seq}`, side = "loyal", ip = `ip${who}-${++seq}`) =>
  (await createPost(uid(who), ip, { caption, side })).meme;
const vote = (who: number, id: string) => upvote(uid(who), `vip${who}`, id);

describe("decrees", () => {
  it("accepts one line of 3 to 120 characters", () => {
    for (const bad of ["ab", "  a ", "x".repeat(121), "two\nlines", "\u200b\u200b\u200b", { $ne: "" }, 5]) {
      expect(parseDecree(bad), JSON.stringify(bad)).toBeNull();
    }
    expect(parseDecree("  Praise   the goat. ")).toBe("Praise the goat.");
    expect(parseDecree("x".repeat(120))).toHaveLength(120);
  });

  it("has a palace list that is safe, valid and fixed for launch day", () => {
    expect(PREPARED.length).toBeGreaterThanOrEqual(30);
    expect(new Set(PREPARED).size).toBe(PREPARED.length);
    for (const text of PREPARED) {
      expect(parseDecree(text), text).toBe(text);
      expect(isAbusive(text), text).toBe(false);
    }
    expect(palaceLaw("2026-12-16").text).toBe("Everyone must praise the Royal Goat.");
    expect(palaceLaw("2027-01-04")).toEqual(palaceLaw("2027-01-04"));
    expect(palaceLaw("2027-01-04").text).not.toBe(palaceLaw("2027-01-05").text);
  });

  it("lets only the ruler decree tomorrow, once", async () => {
    await expect(decree(uid(1), "Praise me.")).rejects.toMatchObject({ status: 403 });
    await crown(uid(1));
    const today = (await getState(null)).law;
    const results = await Promise.allSettled([decree(uid(1), "Praise me."), decree(uid(1), "Praise me more.")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const state = await getState(uid(1));
    expect(state.law).toEqual(today);
    expect(state.nextLaw?.by).toBe(state.me!.name);
    t += DAY_MS;
    expect((await getState(null)).law).toEqual(state.nextLaw);
  });
});

describe("data from before decrees", () => {
  it("shows old memes by side and ignores old law documents", async () => {
    const { db } = await testDb();
    await crown(uid(1));
    const { reign } = await getState(null);
    const old = { kind: "require_word", value: "potato", by: "Old Ruler", reignId: reign!.id };
    await db.collection<{ _id: string }>("g_laws").insertMany([
      { _id: "2027-01-04", ...old },
      { _id: "2027-01-05", ...old },
    ] as never);
    const loyal = await post(2);
    const rebel = await post(3, "old rebel", "rebel");
    const oldLaw = 'Every meme must mention "potato".';
    await db.collection("g_memes").updateMany({}, { $set: { law: oldLaw, lawKind: "require_word", lawValue: "potato" } });
    const state = await getState(null);
    expect(state.law).toEqual(palaceLaw("2027-01-04"));
    expect(state.nextLaw).toBeNull();
    expect(await getMeme(loyal.id)).toMatchObject({ side: "LOYAL", law: oldLaw });
    expect(await getMeme(rebel.id)).toMatchObject({ side: "REBEL", law: oldLaw });
    expect((await decree(uid(1), "Praise me.")).state.nextLaw?.text).toBe("Praise me.");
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

  it("refuses them in captions and decrees", async () => {
    await expect(createPost(uid(1), "a", { caption: "such a f4ggot", side: "loyal" })).rejects.toMatchObject({ status: 400 });
    await crown(uid(1));
    for (const text of ["Everyone is a chutiya.", "Say n i g g e r today.", "Fuck the goat."]) {
      await expect(decree(uid(1), text)).rejects.toMatchObject({ status: 400 });
    }
    await decree(uid(1), "Bring a pakki excuse.");
  });
});

describe("share text and stats", () => {
  it("quotes the decree the meme answered, even a day later", async () => {
    await crown(uid(1));
    await decree(uid(1), "Praise the goat.");
    t += DAY_MS;
    const meme = await post(2, "no", "rebel");
    t += DAY_MS;
    expect(shareText(meme)).toBe("Memeostan decreed: “Praise the goat.” I refused.");
  });

  it("counts visitors, posters, returning posters and shares per day", async () => {
    const visit = (ip: string) => gameRoute(new Request("http://x/api/game", { headers: { "x-forwarded-for": ip } }));
    await visit("1.1.1.1");
    await post(1);
    t += DAY_MS;
    await Promise.all([visit("1.1.1.1"), visit("1.1.1.1"), visit("2.2.2.2")]);
    const meme = await post(1);
    await post(1);
    await post(2);
    await recordShare("a", meme.id);
    await recordShare("a", meme.id);
    await expect(recordShare("a", "nope")).rejects.toMatchObject({ status: 404 });
    const days = await dailyStats();
    expect(days).toHaveLength(14);
    expect(days[0]).toMatchObject({ visitors: 2, posters: 2, returningPosters: 1, shares: 1 });
    expect(days[1]).toMatchObject({ visitors: 1, posters: 1, returningPosters: 0, shares: 0 });
  });
});

describe("official memes", () => {
  const png = Buffer.from("89504e470d0a1a0a0000", "hex");

  it("are labelled, but never crown, revolt, pull the bar or count", async () => {
    process.env.MEMEOSTAN_REVOLT_VOTES = "1";
    await crown(uid(1));
    const { meme } = await seed("Royal Goat", { caption: "boo", side: "rebel", image: png });
    expect(meme).toMatchObject({ official: true, author: "Royal Goat", side: "REBEL", mine: false });
    await vote(2, meme.id);
    await recordShare("a", meme.id);
    expect((await getState(null)).reign!.via).toBe("founding");
    expect((await getState(null)).sides).toEqual({ loyal: 0, rebel: 0, needed: 1 });
    expect((await dailyStats())[0]).toMatchObject({ posters: 0, shares: 0 });
    t = MONDAY + WEEK;
    expect((await getState(null)).reign).toBeNull();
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

describe("founding flag", () => {
  it("is the founder's latest meme with a picture", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000", "hex");
    await crown(uid(1));
    expect((await getState(null)).reign!.flagMemeId).toBeNull();
    await createPost(uid(1), "a", { caption: "one", side: "loyal", image: png });
    t += 1000;
    const { meme } = await createPost(uid(1), "a", { caption: "two", side: "rebel", image: png });
    t += 1000;
    await post(1, "words only");
    expect((await getState(null)).reign!.flagMemeId).toBe(meme.id);
  });
});

describe("posting limits", () => {
  it("requires a side", async () => {
    for (const side of [undefined, "COMPLIED", { $ne: "" }]) {
      await expect(createPost(uid(1), "a", { caption: "x", side })).rejects.toMatchObject({ status: 400 });
    }
  });

  it("refuses bad captions and images", async () => {
    for (const c of ["", "  ​ ", "x".repeat(201), { $gt: "" }]) {
      await expect(createPost(uid(1), "a", { caption: c, side: "loyal" })).rejects.toMatchObject({ status: 400 });
    }
    await expect(createPost(uid(1), "a", { caption: "x", side: "loyal", image: Buffer.from("<svg/>") })).rejects.toMatchObject({ status: 400 });
    await expect(createPost(uid(1), "a", { caption: "x", side: "loyal", image: Buffer.alloc(300 * 1024 + 1) })).rejects.toMatchObject({ status: 413 });
  });

  it("stores, serves and deletes a picture", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000", "hex");
    const { meme } = await createPost(uid(1), "a", { caption: "look", side: "loyal", image: png });
    expect(meme.imageUrl).toBe(`/api/meme/${meme.id}/image`);
    expect(await getMemeImage(meme.id)).toEqual({ data: png, type: "image/png" });
    const res = await imageRoute(new Request("http://x"), { params: Promise.resolve({ id: meme.id }) });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    await vote(2, meme.id);
    await deleteMeme(null, meme.id);
    expect(await getMeme(meme.id)).toBeNull();
    expect(await getMemeImage(meme.id)).toBeNull();
    expect(await (await testDb()).db.collection("g_votes").countDocuments()).toBe(0);
  });

  it("allows 5 posts per 10 minutes per IP, even all at once", async () => {
    const all = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => createPost(uid(i), "same", { caption: `burst ${i}`, side: "loyal" })));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    await expect(createPost(uid(1), "same", { caption: "later", side: "loyal" })).rejects.toMatchObject({ status: 429 });
    t += 10 * 60_000 + 1;
    await createPost(uid(1), "same", { caption: "later", side: "loyal" });
  });

  it("refuses a duplicate caption within the week only", async () => {
    const all = await Promise.allSettled([1, 2, 3, 4].map((n) => post(n, "Same Joke!")));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(post(5, "same  jóke")).rejects.toMatchObject({ status: 409 });
    t += WEEK;
    await post(5, "same joke");
  });

  it("counts consecutive days", async () => {
    await post(1);
    await post(1);
    expect((await getState(uid(1))).me!.streak).toBe(1);
    t += DAY_MS;
    expect((await getState(uid(1))).me!.streak).toBe(1);
    await post(1);
    expect((await getState(uid(1))).me!.streak).toBe(2);
    t += 2 * DAY_MS;
    expect((await getState(uid(1))).me!.streak).toBe(0);
    await post(1);
    expect((await getState(uid(1))).me!.streak).toBe(1);
  });
});

describe("votes", () => {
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

describe("rollover", () => {
  it("crowns last week's most upvoted meme, earliest on a tie, exactly once", async () => {
    const first = await post(1);
    t += 1000;
    const second = await post(2);
    await vote(3, second.id);
    await vote(4, first.id);
    expect((await getState(null)).reign).toBeNull();
    t = MONDAY + WEEK;
    const states = await Promise.all(Array.from({ length: 8 }, () => getState(uid(1))));
    expect(new Set(states.map((s) => s.reign!.id)).size).toBe(1);
    expect(states[0].reign).toMatchObject({ flagMemeId: first.id, via: "election", endsAt: MONDAY + 2 * WEEK });
    expect(states[0].me!.isRuler).toBe(true);
    expect(await (await testDb()).db.collection("g_reigns").countDocuments({ week: MONDAY + WEEK })).toBe(1);
  });

  it("leaves the throne empty without upvotes; late votes do not count", async () => {
    const meme = await post(1);
    t = MONDAY + WEEK;
    await vote(2, meme.id);
    expect((await getState(null)).reign).toBeNull();
    t += WEEK;
    expect((await getState(null)).reign).toBeNull();
  });

  it("founds a reign that lasts until Monday", async () => {
    await crown(uid(1));
    expect((await getState(uid(1))).reign).toMatchObject({ via: "founding", endsAt: MONDAY + WEEK });
    t = MONDAY + WEEK;
    expect((await getState(uid(1))).reign).toBeNull();
  });
});

describe("loyalists vs rebels", () => {
  const sides = async () => (await getState(null)).sides;

  it("scores a player's first meme and every upvote, also while the throne is empty", async () => {
    const rebel = await post(1, "no", "rebel");
    t += 1000;
    await post(1, "no again", "rebel");
    await post(1, "fine then", "loyal");
    const loyal = await post(2);
    expect(await sides()).toEqual({ loyal: 1, rebel: 1, needed: 3 });
    for (const n of [3, 4]) await vote(n, rebel.id);
    await vote(3, loyal.id);
    expect(await sides()).toEqual({ loyal: 2, rebel: 3, needed: 3 });
    expect((await getState(null)).reign).toBeNull();
    t += DAY_MS;
    expect(await sides()).toEqual({ loyal: 0, rebel: 0, needed: 3 });
    await post(1, "new day", "rebel");
    expect(await sides()).toEqual({ loyal: 0, rebel: 1, needed: 3 });
  });

  it("says whether a post moved the bar", async () => {
    const send = (who: number, caption: string) => createPost(uid(who), `ip${who}`, { caption, side: "rebel" });
    expect((await send(2, "first")).moved).toBe(true);
    t += 1000;
    expect((await send(2, "second")).moved).toBe(false);
    await crown(uid(1));
    expect((await send(2, "first of the reign")).moved).toBe(true);
    expect((await send(1, "the ruler")).moved).toBe(false);
    expect((await sides()).rebel).toBe(1);
  });

  it("gives no point for memes from before the rule, so shipping it cannot topple anyone", async () => {
    await crown(uid(1));
    const { db } = await testDb();
    for (const n of [2, 3]) await post(n, `old ${n}`, "rebel");
    await db.collection("g_memes").updateMany({}, { $unset: { point: "" } });
    expect(await sides()).toEqual({ loyal: 0, rebel: 0, needed: 3 });
    t += 1000;
    expect((await createPost(uid(2), "x", { caption: "later", side: "rebel" })).moved).toBe(false);
    expect((await sides()).rebel).toBe(0);
  });

  it("overthrows from posts alone, once, and the earliest rebel meme wins a tie", async () => {
    await crown(uid(1));
    const first = await post(2, "one", "rebel");
    t += 1000;
    await post(3, "two", "rebel");
    expect((await getState(null)).reign!.via).toBe("founding");
    t += 1000;
    const results = await Promise.all([4, 5, 6, 7].map((n) => post(n, `rush ${n}`, "rebel")));
    expect(results).toHaveLength(4);
    const state = await getState(uid(2));
    expect(state.reign).toMatchObject({ via: "revolution", flagMemeId: first.id });
    expect(state.me!.isRuler).toBe(true);
    expect(await (await testDb()).db.collection("g_reigns").countDocuments()).toBe(3);
  });

  it("overthrows the ruler when rebels lead by enough, once", async () => {
    const early = await post(5, "before the reign", "rebel");
    await crown(uid(1));
    const rulers = await post(1, "my own", "rebel");
    const loyal = await post(2);
    const loyal2 = await post(10);
    const rebel = await post(3, "never", "rebel");
    const other = await post(4, "nope", "rebel");
    for (const m of [early, rulers]) await vote(9, m.id);
    expect(await sides()).toEqual({ loyal: 2, rebel: 2, needed: 3 });
    await vote(6, loyal.id);
    await vote(6, loyal2.id);
    await vote(6, other.id);
    expect((await vote(6, rebel.id)).state.sides).toEqual({ loyal: 4, rebel: 4, needed: 3 });
    await vote(7, rebel.id);
    await vote(11, rebel.id);
    // Six rebel points, but the lead is only two.
    expect((await getState(null)).reign!.via).toBe("founding");
    await Promise.all([vote(8, rebel.id), getState(null), getState(null)]);
    const states = await Promise.all(Array.from({ length: 6 }, () => getState(uid(3))));
    for (const s of states) {
      expect(s.reign).toMatchObject({ via: "revolution", flagMemeId: rebel.id, endsAt: MONDAY + WEEK });
      expect(s.me!.isRuler).toBe(true);
      expect(s.sides).toEqual({ loyal: 0, rebel: 0, needed: 3 });
    }
    expect(await (await testDb()).db.collection("g_reigns").countDocuments()).toBe(3); // empty week, founding, revolution
  });
});

describe("today in memeostan", () => {
  it("reports the three latest real events", async () => {
    const palace = `Today’s decree from the palace: “${palaceLaw("2027-01-04").text}”`;
    await seed("Royal Goat", { caption: "official", side: "rebel" });
    expect((await getState(null)).news).toEqual([palace]);

    await crown(uid(1));
    const king = (await getState(uid(1))).me!.name;
    t += 1000;
    await decree(uid(1), "Praise me.");
    expect((await getState(null)).news).toEqual([
      `${king} has decreed for tomorrow: “Praise me.”`,
      `${king} took the throne as first dictator.`,
      palace,
    ]);

    const rebel = await post(2, "never", "rebel");
    await vote(3, rebel.id);
    expect((await getState(null)).news[0]).toBe(`Rebels are 1 point from toppling ${king}.`);
    t += 1000;
    await vote(4, rebel.id);
    const { news } = await getState(null);
    expect(news).toHaveLength(3);
    expect(news[0]).toBe(`${king} has fallen. Long live ${rebel.author}!`);
  });

  it("announces an election when the week turns", async () => {
    const meme = await post(1);
    await vote(2, meme.id);
    t = MONDAY + WEEK + 3 * 3_600_000;
    expect((await getState(null)).news[0]).toBe(`${meme.author} won the throne by election.`);
  });
});

describe("race and share page", () => {
  it("lists this week's top 3 by crown votes, official memes never", async () => {
    const { meme: official } = await seed("Royal Goat", { caption: "official", side: "loyal" });
    const memes = [];
    for (const n of [1, 2, 3, 4]) {
      t += 1000;
      memes.push(await post(n));
    }
    await vote(9, official.id);
    expect((await getState(null)).race).toEqual([]);
    for (const [voter, meme] of [[5, 3], [6, 3], [7, 1], [8, 0], [9, 2]]) await vote(voter, memes[meme].id);
    expect((await getState(null)).race.map((m) => [m.id, m.votes])).toEqual([[memes[3].id, 2], [memes[0].id, 1], [memes[1].id, 1]]);
    t += WEEK;
    expect((await getState(null)).race).toEqual([]);
  });

  it("knows the viewer's vote and whether an upvote weakens the ruler", async () => {
    await crown(uid(1));
    const rebel = await post(2, "no", "rebel");
    const loyal = await post(3);
    const own = await post(1, "mine", "rebel");
    expect(await getMeme(rebel.id, uid(4))).toMatchObject({ voted: false, mine: false, weakens: true });
    expect((await getMeme(loyal.id))!.weakens).toBe(false);
    expect((await getMeme(own.id))!.weakens).toBe(false);
    await vote(4, rebel.id);
    expect(await getMeme(rebel.id, uid(4))).toMatchObject({ voted: true, upvotes: 1 });
    expect((await getMeme(rebel.id, uid(2)))!.mine).toBe(true);
    t += WEEK;
    expect((await getMeme(rebel.id))!.weakens).toBe(false);
  });

  it("labels memes from earlier decrees", async () => {
    const meme = await post(1);
    const label = async () => {
      const { law, now } = await getState(null);
      return decreeLabel(meme, law.text, now).label;
    };
    expect(await label()).toBe("Decree");
    expect(decreeLabel(meme, "Something else.", t).label).toBe("Earlier decree");
    t += DAY_MS;
    expect(await label()).toBe("Yesterday’s decree");
    t += DAY_MS;
    expect(await label()).toBe("Earlier decree");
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
    const state = await getState(null);
    expect(state.sides).toMatchObject({ loyal: 0, rebel: 0 });
    expect((await dailyStats())[0].posters).toBe(0);
    await vote(1, posted[0].id);
    expect((await getState(null)).race).toEqual([]);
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
    await seed("Royal Goat", { caption: "by hand", side: "loyal" });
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
    body.set("side", "loyal");
    return new Request(url, { method: "POST", body, headers: { host: "memeostan.test", ...extra } });
  };

  it("makes an httpOnly identity on first write", async () => {
    const res = await postRoute(form("hello", { origin: "http://memeostan.test", "x-forwarded-for": "6.6.6.6, 1.2.3.4" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/^mm_uid=[a-f0-9]{32}; .*HttpOnly; SameSite=Lax/);
    expect((await res.json()).meme.mine).toBe(true);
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

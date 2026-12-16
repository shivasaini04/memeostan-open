// Runs against a real MongoDB, only ever the memeostan_test database.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as adminRoute } from "../../app/api/admin/route";
import { POST as postRoute } from "../../app/api/game/post/route";
import { POST as upvoteRoute } from "../../app/api/game/upvote/route";
import { GET as imageRoute } from "../../app/api/meme/[id]/image/route";
import { connectToDatabase } from "../mongodb";
import { crown, createPost, recordShare, seed, decree, deleteMeme, upvote } from "./actions";
import { aiLaw, judge, parseLaw, PREPARED } from "./laws";
import { getMeme, getMemeImage, getState } from "./store";
import { hasSlur, isAbusive } from "./words";
import { shareText } from "../../components/game/client";
import { GET as gameRoute } from "../../app/api/game/route";
import { dailyStats } from "./stats";
import { DAY_MS, setClock } from "./time";
import type { LawKind } from "./types";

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
const post = async (who: number, caption = `meme number ${++seq}`, ip = `ip${who}-${++seq}`) =>
  (await createPost(uid(who), ip, { caption })).meme;
const vote = (who: number, id: string) => upvote(uid(who), `vip${who}`, id);
/** A caption that breaks / obeys whatever today's law is. */
async function caption(guilty: boolean) {
  const { law } = await getState(null);
  const n = ++seq;
  const options = [`${law.value} q${n}`, `q${n}`, `q${n} a b c d e f g h i j k l m n o p`, `${n}`];
  return options.find((c) => (judge(law, c) === "GUILTY") === guilty)!;
}

describe("laws", () => {
  const is = (kind: LawKind, value: string, text: string) => judge({ kind, value }, text);

  it("matches whole words, any case, through accents and invisible characters", () => {
    for (const s of ["POTATO!", "my pótato.", "po​tato", "pot­ato", "ｐｏｔａｔｏ", "pоtatо", "potato's", "a_potato"]) {
      expect(is("ban_word", "potato", s), s).toBe("GUILTY");
      expect(is("require_word", "potato", s), s).toBe("COMPLIED");
    }
    for (const s of ["potatoes", "sweetpotato", "potato2"]) expect(is("ban_word", "potato", s), s).toBe("COMPLIED");
    expect(is("ban_word", "चाय", "गरम चाय!")).toBe("GUILTY");
    expect(is("ban_word", "चाय", "चय")).toBe("COMPLIED");
  });

  it("judges letters and word counts", () => {
    expect(is("no_letter", "e", "Éclair")).toBe("GUILTY");
    expect(is("no_letter", "e", "a​cat")).toBe("COMPLIED");
    expect(is("max_words", "2", "don't stop 🔥")).toBe("COMPLIED");
    expect(is("max_words", "2", "one.two.three")).toBe("GUILTY");
  });

  it("validates templates", () => {
    for (const [k, v] of [["ban_word", "a"], ["ban_word", "two words"], ["ban_word", "x".repeat(21)], ["max_words", "0"], ["max_words", "31"], ["max_words", "2.5"], ["no_letter", "ab"], ["no_letter", "1"], ["free", "x"], ["ban_word", { $ne: "" }]]) {
      expect(parseLaw(k, v), JSON.stringify([k, v])).toBeNull();
    }
    expect(parseLaw("max_words", 30)).toEqual({ kind: "max_words", value: "30" });
    expect(PREPARED.length).toBeGreaterThanOrEqual(30);
    for (const [k, v] of PREPARED) expect(parseLaw(k, v)).not.toBeNull();
    expect(aiLaw("2027-01-04")).toEqual(aiLaw("2027-01-04"));
    expect(aiLaw("2027-01-04").value).not.toBe(aiLaw("2027-01-05").value);
  });

  it("lets only the ruler decree tomorrow, once", async () => {
    await expect(decree(uid(1), "ban_word", "cat")).rejects.toMatchObject({ status: 403 });
    await crown(uid(1));
    const today = (await getState(null)).law;
    const results = await Promise.allSettled([decree(uid(1), "ban_word", "cat"), decree(uid(1), "ban_word", "dog")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const state = await getState(uid(1));
    expect(state.law).toEqual(today);
    expect(state.nextLaw?.by).toBe(state.me!.name);
    t += DAY_MS;
    expect((await getState(null)).law).toEqual(state.nextLaw);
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
    for (const [, v] of PREPARED) expect(isAbusive(v), v).toBe(false);
  });

  it("refuses them in captions and decrees", async () => {
    await expect(createPost(uid(1), "a", { caption: "such a f4ggot" })).rejects.toMatchObject({ status: 400 });
    await crown(uid(1));
    for (const word of ["chutiya", "nigger", "Fuck"]) {
      await expect(decree(uid(1), "require_word", word)).rejects.toMatchObject({ status: 400 });
    }
    await decree(uid(1), "require_word", "pakki");
  });
});

describe("share text and stats", () => {
  it("keeps the crime after the law rolls over", async () => {
    await crown(uid(1));
    await decree(uid(1), "ban_word", "cat");
    t += DAY_MS;
    const meme = await post(2, "cat");
    expect(meme).toMatchObject({ lawKind: "ban_word", lawValue: "cat" });
    expect(shareText(meme)).toBe("It was illegal to say “cat”. I was arrested.");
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

  it("are labelled and judged, but never crown, revolt or count", async () => {
    process.env.MEMEOSTAN_REVOLT_VOTES = "1";
    await crown(uid(1));
    const { meme } = await seed("Royal Goat", { caption: await caption(true), image: png });
    expect(meme).toMatchObject({ official: true, author: "Royal Goat", verdict: "GUILTY", mine: false });
    await vote(2, meme.id);
    await recordShare("a", meme.id);
    expect((await getState(null)).reign!.via).toBe("founding");
    expect((await getState(null)).revolution!.upvotesSoFar).toBe(0);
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
    await createPost(uid(1), "a", { caption: "one", image: png });
    t += 1000;
    const { meme } = await createPost(uid(1), "a", { caption: "two", image: png });
    t += 1000;
    await post(1, "words only");
    expect((await getState(null)).reign!.flagMemeId).toBe(meme.id);
  });
});

describe("posting limits", () => {
  it("refuses bad captions and images", async () => {
    for (const c of ["", "  ​ ", "x".repeat(201), { $gt: "" }]) {
      await expect(createPost(uid(1), "a", { caption: c })).rejects.toMatchObject({ status: 400 });
    }
    await expect(createPost(uid(1), "a", { caption: "x", image: Buffer.from("<svg/>") })).rejects.toMatchObject({ status: 400 });
    await expect(createPost(uid(1), "a", { caption: "x", image: Buffer.alloc(300 * 1024 + 1) })).rejects.toMatchObject({ status: 413 });
  });

  it("stores, serves and deletes a picture", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000", "hex");
    const { meme } = await createPost(uid(1), "a", { caption: "look", image: png });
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

describe("revolution", () => {
  it("overthrows the ruler once, and the new ruler starts at full strength", async () => {
    process.env.MEMEOSTAN_REVOLT_VOTES = "3";
    const early = await post(5, await caption(true));
    await crown(uid(1));
    const rulers = await post(1, await caption(true));
    const obeys = await post(2, await caption(false));
    const rebel = await post(3, await caption(true));
    const other = await post(4, await caption(true));
    expect(rebel.verdict).toBe("GUILTY");
    expect(obeys.verdict).toBe("COMPLIED");
    for (const m of [early, rulers, obeys]) await vote(9, m.id);
    expect((await getState(null)).revolution).toEqual({ strength: 100, upvotesNeeded: 3, upvotesSoFar: 0 });
    await vote(6, other.id);
    await vote(6, rebel.id);
    expect((await getState(null)).revolution!.strength).toBe(34);
    await Promise.all([vote(7, rebel.id), getState(null), getState(null)]);
    const states = await Promise.all(Array.from({ length: 6 }, () => getState(uid(3))));
    for (const s of states) {
      expect(s.reign).toMatchObject({ via: "revolution", flagMemeId: rebel.id, endsAt: MONDAY + WEEK });
      expect(s.me!.isRuler).toBe(true);
      expect(s.revolution!.strength).toBe(100);
    }
    expect(await (await testDb()).db.collection("g_reigns").countDocuments()).toBe(3); // empty week, founding, revolution
  });
});

describe("routes", () => {
  const url = "http://memeostan.test/api";
  const form = (text: string, extra: Record<string, string> = {}) => {
    const body = new FormData();
    body.set("caption", text);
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
    expect((await getState(null)).memes).toHaveLength(0);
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

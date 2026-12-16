# Memeostan: one screen

"A meme country: the best meme takes the throne, and the ruler makes the decrees."
One page. A stranger on a phone posts within 10 seconds. No sign-up, no nav, no currency.
Contract: `src/lib/game/types.ts`.

## Rules
- Days and weeks are UTC. Week starts Monday 00:00.
- Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on first write. Auto funny name. No passport.
- Decree ("law" in code): one per day, a free-text line of 3..120 characters; slurs and abusive words refused. The ruler may set TOMORROW's, once (never retroactive). With no ruler or no decree, the palace picks from a prepared list of 30+, deterministic by date (2026-12-16 is fixed). No LLM calls. Nothing judges captions against it.
- Post: caption required (1..200 chars), image optional, and the poster picks a side: Obey or Rebel, stamped LOYAL or REBEL. Ruler's own posts too.
- Old data: the stored field `verdict` holds the side (COMPLIED = loyal, GUILTY = rebel), so earlier memes keep their old law text and need no migration. Old kind/value law documents are ignored.
- Official memes: on the first read of each day, 3 are posted from characters in `public/stickers/` with prewritten lines that work under any decree (both sides, rotating by date; no cron, no LLM). Skipped if the day already has an official meme; deleted ones are not re-added. Never counted in crown, bar, race, news or stats.
- Upvote: once per meme per browser and per hashed IP, never your own. No downvotes.
- Crown: at week rollover, author of the previous week's most upvoted meme (>=1 upvote; tie = earliest) rules; that meme is the flag. None = empty throne.
- Founding: admin can crown their own browser (first dictator).
- Loyalists vs Rebels: points on loyal against points on rebel memes of the current reign, excluding official memes and the ruler's own. Every upvote is 1 point; each player's FIRST meme of the reign is also 1 point (later ones are not; memes posted before this rule never score one). The ruler falls when rebel - loyal >= MEMEOSTAN_REVOLT_VOTES (default 3), from a post or an upvote; the author of the most upvoted rebel meme (tie = earliest) rules until the week ends. With an empty throne the bar scores today's memes the same way.
- Rollover is lazy (on read), idempotent and safe under concurrent requests.
- Streak: consecutive UTC days the player has posted.
- Safety: 5 posts / 10 min per hashed IP; duplicate caption in the same week refused; image max 300KB after browser resize, jpeg/webp/png verified by magic bytes, served with nosniff; admin delete (ADMIN_KEY env; disabled if unset) removes meme, image, votes.
- Storage: new MongoDB collections prefixed `g_`, one document per item. Never touch the old state collection.
- Behind Caddy: client IP is the LAST entry of X-Forwarded-For.

## Screen (phone first, 390px)
Top to bottom: one-line header; ruler card (name, flag meme, days left, Loyalists vs Rebels bar with how many more rebel points topple the ruler); "Today in Memeostan" (the three latest real events: a ruler taking the throne or falling, today's and tomorrow's decree, rebels one point from winning; derived from reigns and decrees, no counts, no official memes); TODAY'S DECREE big, countdown to the next; post box (caption, add picture, Obey, Rebel); side card after posting with Share (says if the meme moved the bar); meme feed (current UTC day only) with upvote. Ruler additionally sees "Decree for tomorrow". Empty throne: "The throne is empty. Most upvoted meme this week takes it."
One card style, two fonts, readable body text, targets >=44px, no ticker, stickers or boot screen.

Post box pictures: one of the cartoons in `public/stickers/` (attached in the browser like any photo), the player's own photo, or none (words get a bold card). "Race for the throne" sits under the post box: top 3 non-official memes of the week by crown votes, hidden without votes. Memes from an earlier decree are labelled "Yesterday's decree" or "Earlier decree" and drawn quieter. Under the bar: "Official memes don't count."

## Share
/m/[id]: server-rendered, the meme, side stamp, decree, upvote button (same rules), "Post your own", "Overthrow the ruler" button to /. Open Graph + X card with 1200x630 image. Home has its own preview image showing today's decree.
Share buttons (side card, your own memes, /m/[id]) use the share sheet, else copy the link ("Link copied"), else show it as selectable text.
Share text: "Memeostan decreed: “<decree>” I obeyed. <url>" / "... I refused. <url>"

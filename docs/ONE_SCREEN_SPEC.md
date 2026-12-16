# Memeostan: one screen

"A meme country: the best meme takes the throne, and the ruler makes the laws."
One page. A stranger on a phone posts within 10 seconds. No sign-up, no nav, no currency.
Contract: `src/lib/game/types.ts`.

## Rules
- Days and weeks are UTC. Week starts Monday 00:00.
- Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on first write. Auto funny name. No passport.
- Law: one per day. The ruler may decree TOMORROW's law from a template (never retroactive). Otherwise the AI picks from a prepared list of 30+, deterministic by date. No LLM calls.
- Templates: ban_word, require_word, max_words (1..30), no_letter (a single a-z letter; never one that makes posting impossible is fine, all letters allowed). Words: 2..20 letters.
- Post: caption required (1..200 chars), image optional. Police judge the CAPTION instantly: COMPLIED or GUILTY. Both can be shared. Ruler's own posts are judged too.
- Upvote: once per meme per browser and per hashed IP, never your own. No downvotes.
- Crown: at week rollover, author of the previous week's most upvoted meme (>=1 upvote; tie = earliest) rules; that meme is the flag. None = empty throne.
- Founding: admin can crown their own browser (first dictator).
- Revolution: while there is a ruler, upvotes on GUILTY memes posted during this reign (not the ruler's) count. strength = 100 - 100*count/needed, needed = env MEMEOSTAN_REVOLT_VOTES (default 10). At 0 the reign ends: author of the most upvoted guilty meme rules until the week ends.
- Rollover is lazy (on read), idempotent and safe under concurrent requests.
- Streak: consecutive UTC days the player has posted.
- Safety: 5 posts / 10 min per hashed IP; duplicate caption in the same week refused; image max 300KB after browser resize, jpeg/webp/png verified by magic bytes, served with nosniff; admin delete (ADMIN_KEY env; disabled if unset) removes meme, image, votes.
- Storage: new MongoDB collections prefixed `g_`, one document per item. Never touch the old state collection.
- Behind Caddy: client IP is the LAST entry of X-Forwarded-For.

## Screen (phone first, 390px)
Top to bottom: one-line header; ruler card (name, flag meme, days left, throne meter); TODAY'S LAW big, countdown to the next; post box (caption, add picture, Post); verdict card after posting with "Share on X"; meme feed with upvote. Ruler additionally sees "Decree tomorrow's law". Empty throne: "The throne is empty. Most upvoted meme this week takes it."
One card style, two fonts, readable body text, targets >=44px, no ticker, stickers or boot screen.

## Share
/m/[id]: server-rendered, the meme, verdict stamp, law, "Overthrow the ruler" button to /. Open Graph + X card with 1200x630 image. Home has its own preview image showing today's law.
Share text: "Today it is illegal to <law>. I was arrested. <url>" / "I obeyed the law of Memeostan. <url>" (write naturally per law kind).

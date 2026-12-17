# Memeostan: one law a day, one tap

"A random person rules the internet and makes one law a day. Everyone votes obey or rebel. If rebels win, the ruler is out, and the next ruler could be you."
One page. A stranger on a phone understands it and votes with one tap in five seconds. No sign-up.
Contract: `src/lib/game/types.ts`.

## Rules
- Days are UTC. Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on the first write. Auto funny name.
- Vote: Obey or Rebel, once per player per day, final. At most 5 votes per hashed IP per day. Nobody votes on a law they wrote.
- The split is shown only to those who voted, and to the ruler under their own law. Percentages; the total only from 20 votes up.
- Day end, if the day's law was the ruler's: more Rebel than Obey with at least MEMEOSTAN_MIN_VOTES (default 3) votes and the ruler falls. A tie or fewer votes and they stay.
- The ruler writes tomorrow's law once a day: 3..120 characters on one line, slurs and abusive words refused. A ruler who had a full day and wrote nothing for the next loses the throne ("fell asleep").
- The next ruler, after a fall, a sleep or an empty throne, is drawn at random from ALL of that day's voters, Obey and Rebel alike, never the ruler who just lost it. No voters: empty throne. Nothing on screen may suggest that one side has better odds.
- A new ruler starts at midnight under a palace law and cannot be voted out that day, but must write tomorrow's. A fallen ruler's law for the next day is dropped. No terms: "day N of their rule".
- Palace laws: a prepared list of 40+ everyday arguments, by date. No politics, religion, sex, caste, nationality or real people. No LLM calls.
- Memes: optional, after voting; the side is the vote (a ruler defends their own law). Caption 1..200, picture optional. Upvotes: once per meme per browser and per IP, never your own. Neither touches the throne.
- Official memes: 3 a day from characters in `public/stickers/`, posted on the first read of the day. Opinions, never votes, not in the stats.
- Admin (ADMIN_KEY; disabled if unset): crown the calling browser, delete a meme, seed an official meme, stats. Crowning takes effect at once, keeps today's law and votes, and that day does not count as a full day.
- Safety: 5 posts / 10 min per hashed IP; duplicate caption in the same week refused; pictures max 300KB, jpeg/webp/png by magic bytes, nosniff. Behind Caddy the client IP is the LAST entry of X-Forwarded-For.

## How a day turns
`g_throne` has one document per day: the ruler, the law, and how the day before ended. The first read of a day counts the votes of the last known day, draws if needed, and inserts the next document. `_id` is the day, so of many simultaneous requests one draw is stored and all read it. Missed days are settled one by one.
Votes are in `g_ballots` (`_id` = day + player; unique day + IP + slot 0..4).

## Data from before daily votes
No migration to run. With no `g_throne` yet, the first read makes today's document from the newest `g_reigns` entry: that ruler stays and keeps the start date of their rule. What a ruler wrote for today or tomorrow stands; otherwise today gets a palace law. That day is not a full day, so the ruler cannot fall asleep until the end of the next one. Old memes, upvotes (`g_votes`) and share links are read as they are (`verdict`: COMPLIED = obey, GUILTY = rebel). `g_reigns` is never written again.

## Screen (phone first, 390x844)
1. One-line header with Help.
2. Returning visitor: small card with how yesterday ended. If they are the ruler, instead: "You are the ruler", with the form for tomorrow's law. On the day they win it fills the screen.
3. Today's law, very large, and who made it. OBEY and REBEL, both visible without scrolling. What is at stake: "Vote either way: if the ruler falls, the next one could be you." If the ruler cannot fall today it says so. Countdown.
4. After voting the buttons become the split: "You rebelled with 62%", "You are in the draw" (only when true, on either side), when to come back in local time, Share.
5. "Defend your side": the optional meme box.
6. Small: the ruler, day N, the last three changes on the throne. Then today's memes.

One card style, two fonts, readable body text, targets >=44px.

## Share
The law: "Today's law of the internet: “<law>” Obey or rebel? <url>/?d=<day>". A meme: the law, its author's side and /m/[id]. Never the split. The home preview image shows today's law and "Obey or rebel?".
Share buttons use the share sheet, else copy the text and link ("Link copied"), else show the link as selectable text.

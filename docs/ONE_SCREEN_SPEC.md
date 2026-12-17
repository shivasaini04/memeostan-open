# Memeostan: one comeback, judged head to head

Pick a side on today's silly law. Beat the other side's line with one comeback. Strangers judge whose is funnier, and the funniest rebel can take the throne.
One page. A stranger on a phone understands it and votes with one tap in five seconds. Then one line to beat, and others to judge. Nothing needs another person to be online. No sign-up.
Contract: `src/lib/game/types.ts`. Waiting times: `src/lib/game/timing.ts`.

## Rules
- Days are UTC. Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on the first write, with an automatic name and face. Citizens can change the face and re-roll the name, never type one.
- Vote on today's law: Obey or Rebel, once per citizen per day, final. At most 30 votes per hashed IP per day. Nobody votes on a law they wrote.
- The split is shown only to those who voted, and to the ruler under their own law. Percentages; the total only from 20 votes up.
- Laws of a day: the law in force, and five side laws from `palace.ts`, ten days until they repeat. On the law your side is your vote (the ruler of their own law obeys); on a side law you pick one.
- The line: what the other side says about that law, the same for everybody that day. For rebels on a ruler's law it is the ruler's own defence (up to 100 characters, optional, written with the law). Otherwise the palace writes it ("The palace says"): each palace law has one for both sides, and there are six general ones for laws it does not know.
- A comeback: 1..100 characters, one per law and citizen, final. It needs a vote first. 20 tries per citizen and 200 per network in 10 minutes.
- A duel: two comebacks to the same line, without names or any hint who is the jester. One tap, final. Then names, faces, how many duels each has won, and what the others chose. Never your own, never the same pair twice for one person, nothing you reported, nobody you blocked. At most 30 verdicts per hashed IP and pair, and 60 wins per hashed IP and comeback in 10 minutes. Also without having voted, from a shared link.
- Which two: first a comeback this citizen has not seen, then one at the front, then one with fewer than 5 verdicts, then the rest; among equals the one with the fewest verdicts. Against it one they have not seen, of similar strength, rather a citizen's than the jester's. Not the same law twice in a row if there is another.
- "Judge 3 and yours goes to the front of the queue": each verdict counts for your latest comeback that does not have 3 yet. With 3 it comes before all others until it has 10 verdicts. Open screens fetch the new front within seconds.
- The palace jester: 2 or 3 comebacks to every line, written by us. With fewer than 6 citizens on a line the jester fills up to 6, with at most 3. Always "Palace jester" on the reveal, explained in Help, never ranked, not reportable, no reactions.
- Points: 1 for each duel won that day, 0.5 against the jester, shown rounded down. Titles: Citizen, Troublemaker (3), Orator (10), Minister (25).
- Rank: by your best comeback, from 5 verdicts. Order: lower end of the 95% Wilson interval of its wins, verdicts against the jester at half weight; ties go to the older comeback. Places are counted for each side of the day's vote: "3rd funniest rebel". Whoever has not voted has none.
- Heir to the throne, shown only while the throne can fall: the funniest rebel under the ruler's own law; the funniest voter if the ruler has no law for tomorrow yet, or there is no ruler.
- Live argument, a bonus: when somebody on the other side of the day's law is here (asked for news in the last MEMEOSTAN_LIVE_SECONDS, 10), both see an offer. One asks, the other says yes within MEMEOSTAN_ASK_SECONDS (25) or not. The ruler is offered first. Two meet at most once a day; whoever says no is left in peace for 10 minutes; blocked is for good. Nobody is ever called away or waiting.
- It has 3 lines each of up to 140 characters, in turns. It ends after them, when someone gives up (the other wins), when someone leaves, or after MEMEOSTAN_SILENCE_SECONDS (60) without writing. If both spoke and nobody left or gave up, it appears among the cards to judge; 3 judges and a majority decide. No points.
- Day end, if the day's law was the ruler's: more Rebel than Obey with at least MEMEOSTAN_MIN_VOTES (default 3) votes and the ruler falls. A tie or fewer votes and they stay.
- A ruler who had a full day and wrote nothing for the next loses the throne ("fell asleep").
- Succession after a revolt: the first in rank among rebels, whatever law the comeback was for. After a sleep or with an empty throne: the first in rank of all voters. Nobody ranked: a random voter of that day, either side. No voters: empty throne. Never the ruler who just lost it. The new ruler's first day is under a palace law, so they are safe that day.
- No terms: "day N of their rule". Nothing on screen may suggest that one side has better odds than these rules give it.
- Reactions: 😂 👑 🍅 to the comeback you picked, or to both of a live argument you judged. One per citizen, changeable, 60 per citizen in 10 minutes. They see who sent it. Verdicts never say whose they are.
- News within seconds: "Your comeback beat Soggy Goose 54's", losses, reactions, and how a live argument was judged.
- Everything is public. No private messages. Slurs, links, handles, emails and phone numbers are refused in comebacks, defences, lines and laws; abusive words also in laws.
- Reports: one per citizen and item, on comebacks and live arguments. 3 citizens on 3 networks hide one for everyone, and it counts for nothing. The law in force is flagged instead; if an admin deletes it, the comebacks to it go too. What an admin restores can't be hidden by reports again.
- Admin (ADMIN_KEY; disabled if unset): crown the calling browser, stats, list reported, delete, restore. Crowning takes effect at once, keeps today's law and votes, and that day does not count as a full day.
- No fake players, bot replies or invented numbers. The jester is the only voice that is not a visitor, and it says so. No counters of who is online, streaks, leaderboards, followers or push notifications. No LLM calls.
- Behind Caddy the client IP is the LAST entry of X-Forwarded-For.

## How a day turns
`g_throne` has one document per day: the ruler, the law, and how the day before ended. The first read of a day settles the last known day and inserts the next document. `_id` is the day, so of many simultaneous requests one result is stored and all read it. Missed days are settled one by one.
Votes are in `g_ballots` (`_id` = day + citizen). Comebacks are in `g_comebacks`, with their counts; unique on day, law and citizen, so each has one. The jester's are stored the same way, with fixed ids and no citizen, by the first read of the day. `g_duels` counts each pair (`_id` = both ids), `g_picks` has one document per verdict (`_id` = pair + citizen). Live arguments are in `g_fights`, one document each; every step is one conditional update on it, so nobody can take a turn twice, and its `_id` is made of the day and both citizens. Their verdicts are in `g_verdicts`. Then `g_reactions`, `g_blocks` and `g_reports`. Silence is settled by whoever reads next. News is not stored: `feed.ts` reads it by index, since the time of the last answer. Votes and verdicts take a numbered slot per network under a unique index, which holds the limit under load.

## Data from before
No migration to run. With no `g_throne` yet, the first read makes today's document from the newest `g_reigns` entry: that ruler stays and keeps the start date of their rule. What a ruler wrote for today or tomorrow stands; otherwise today gets a palace law. That day is not a full day, so the ruler cannot fall asleep until the end of the next one. Old players keep their name and get a face from their id. Old memes open at /m/[id], read-only. `g_reigns` is never written again.

## Screen (phone first, 390x844)
1. One-line header: your name and face (opens the citizen sheet: face, new name, days here, duels won, times you ruled), your title, and Help.
2. Returning visitor: small card with how yesterday ended. If they are the ruler, instead: "You are the ruler", with the form for tomorrow's law and its defence. On the day they win it fills the screen.
3. Today's law, very large, with its maker's face. OBEY and REBEL, both visible without scrolling. "It's a vote. Nobody checks if you obey." What is at stake. Countdown.
4. After voting: the stamp and the split, and right below it on purple the line to beat, big, with who says it, and a box "Your comeback?". Beside it: "Everyone can read this."
5. Judging: the law, the line, "Which comeback is funnier?" and two big cards. After the tap a stamp on the one you chose, names and faces in the place of "Who wrote this?", the result in words, one big Next, the reactions, Share. A tap elsewhere on the card or a swipe also goes on; taps in the first 0.45 s do not. Cards are fetched ahead and verdicts saved behind; what fails is sent again. With reduced motion, no animation and no vibration.
   Above it one line about your own: "Judge 3 and yours goes to the front of the queue" with three dots, then its wins and losses, then its rank.
6. After those three, "Beat another line": the next side law, Obey or Rebel, then its line and the box. "Keep judging" is always there.
7. Below the duel: the offer of a live argument, if somebody is here. Being asked drops in at the top, with "Yes, now" and "Not now".
8. Your comebacks with wins, losses, rank and Share, your points and the next title. Then today's law as one slim line; a tap opens the countdown, when to come back in local time and in this same browser, and Share. Then the ruler, day N, who is the funniest rebel if the throne can fall, and the last three changes on the throne.
   News drops in at the top of the screen wherever you have scrolled, one line at a time. Asked every 4 seconds while the page is visible; the rest of the page every 30.
   On arrival: the live argument you are in, else today's line if you have not answered it, else judging.

One card style, two fonts, readable body text, targets >=44px.

## Share
Today's law: /?d=<day>. A duel: /c/[id], where a newcomer picks with one tap. Text: the line and "Which comeback is funnier?". Preview image: the line and both comebacks. Never names or who is ahead. Sharing your own comeback shares a duel with it.
Share buttons use the share sheet, else copy the text and link ("Link copied"), else show the link as selectable text.

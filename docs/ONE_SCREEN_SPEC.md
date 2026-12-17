# Memeostan: one law a day, then the stack

A country where nobody knows who you are in real life. The ruler makes today's law; citizens write rival laws. If rebels win, the best rival law takes the throne.
One page. A stranger on a phone understands it and votes with one tap in five seconds. No sign-up.
Contract: `src/lib/game/types.ts`.

## Rules
- Days are UTC. Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on the first write, with an automatic name and face. Citizens can change the face and re-roll the name, never type one.
- Vote on today's law: Obey or Rebel, once per citizen per day, final. At most 30 votes per hashed IP per day. Nobody votes on a law they wrote.
- The split is shown only to those who voted, and to the ruler under their own law. Percentages; the total only from 20 votes up.
- The stack: after voting, other laws one card at a time, judged with the same tap. Once per citizen per law, never your own, at most 30 per hashed IP per law. Citizens' laws of the day come first, those with the fewest judgments ahead, with some luck. Below 5 judgments no percentage is shown.
- Palace laws fill the stack: 15 a day from `filler.ts`, labelled "Palace". Each keeps one record for good, and a citizen judges it once. They can never win. Every number shown is a real count.
- Rival law: one a day, after voting, 3..120 characters on one line, slurs and abusive words refused, not the same as another of that day. The ruler writes tomorrow's law instead.
- Day end, if the day's law was the ruler's: more Rebel than Obey with at least MEMEOSTAN_MIN_VOTES (default 3) votes and the ruler falls. A tie or fewer votes and they stay.
- A ruler who had a full day and wrote nothing for the next loses the throne ("fell asleep").
- Succession after a fall, a sleep or an empty throne: the best liked citizen's law of that day becomes the law, and its writer the ruler, at stake from that first day. Ranked by the Wilson lower bound (95%) of the share that would obey; at least 3 judgments and one obey; ties go to the earliest. No such law: a random voter of that day, either side, under a palace law and safe for that day. No voters: empty throne. Never the ruler who just lost it, never a hidden or deleted law.
- No terms: "day N of their rule". Nothing on screen may suggest that one side has better odds.
- Replies: public, 1..140 characters, slurs refused, 5 per citizen and 30 per network in 10 minutes. No private messages.
- Reports: one per citizen and item. 3 citizens on 3 networks hide a law or reply for everyone. The law in force is flagged instead. What an admin restores can't be hidden by reports again.
- Admin (ADMIN_KEY; disabled if unset): crown the calling browser, stats, list reported, delete, restore. Crowning takes effect at once, keeps today's law and votes, and that day does not count as a full day.
- No counters of who is online, streaks, leaderboards, followers, notifications or fake players. No LLM calls.
- Behind Caddy the client IP is the LAST entry of X-Forwarded-For.

## How a day turns
`g_throne` has one document per day: the ruler, the law, and how the day before ended. The first read of a day settles the last known day and inserts the next document. `_id` is the day, so of many simultaneous requests one result is stored and all read it. Missed days are settled one by one.
Votes are in `g_ballots` (`_id` = day + citizen). Laws to judge are in `g_rivals` (`day` only on citizens' laws), judgments in `g_judgments` (`_id` = law + citizen), then `g_replies` and `g_reports`. Votes and judgments take a numbered slot per network under a unique index, which holds the limit under load.

## Data from before
No migration to run. With no `g_throne` yet, the first read makes today's document from the newest `g_reigns` entry: that ruler stays and keeps the start date of their rule. What a ruler wrote for today or tomorrow stands; otherwise today gets a palace law. That day is not a full day, so the ruler cannot fall asleep until the end of the next one. Old players keep their name and get a face from their id. Old memes open at /m/[id], read-only. `g_reigns` is never written again.

## Screen (phone first, 390x844)
1. One-line header: your name and face (opens the citizen sheet: face, new name, days here, laws written, times you ruled) and Help.
2. Returning visitor: small card with how yesterday ended. If they are the ruler, instead: "You are the ruler", with the form for tomorrow's law. On the day they win it fills the screen.
3. Today's law, very large, with its maker's face. OBEY and REBEL, both visible without scrolling. "It's a vote. Nobody checks if you obey." What is at stake. Countdown.
4. After voting the card shrinks to the split ("73% rebelled with you"), when to come back in local time and in this same browser, and Share.
5. The stack: one card, both buttons visible without scrolling. A tap shows the result for a moment, then the next card comes by itself; Next skips the wait, and with the keyboard or reduced motion only Next moves on. Cards are fetched ahead and judgments saved behind; what fails is sent again.
6. After 3 cards, once: "Want the throne? Write the law you would make." A button keeps it reachable. Then the "Your law" card, which updates by itself every 10 seconds.
7. Small: the ruler, day N, the last three changes on the throne.

One card style, two fonts, readable body text, targets >=44px.

## Share
Today's law: /?d=<day>. A citizen's law: /l/[id], where anyone can judge it, reply and report. Text and preview image: the law and "Obey or rebel?". Never the split.
Share buttons use the share sheet, else copy the text and link ("Link copied"), else show the link as selectable text.

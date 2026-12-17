# Memeostan: argue with a stranger

Pick a side on today's silly law. Argue with someone who picked the other side, three lines each. The country decides who won. Win, and you rise to the throne.
One page. A stranger on a phone understands it and votes with one tap in five seconds. One more tap and they answer a real person. No sign-up.
Contract: `src/lib/game/types.ts`. Waiting times: `src/lib/game/timing.ts`.

## Rules
- Days are UTC. Identity: random httpOnly cookie (SameSite=Lax, Secure in production), made on the first write, with an automatic name and face. Citizens can change the face and re-roll the name, never type one.
- Vote on today's law: Obey or Rebel, once per citizen per day, final. At most 30 votes per hashed IP per day. Nobody votes on a law they wrote.
- The split is shown only to those who voted, and to the ruler under their own law. Percentages; the total only from 20 votes up.
- Topics: the day's law, and five side topics a day from `topics.ts`. Arguing needs a vote first. On the law your side is your vote (the ruler of their own law obeys); on a side topic it is the side you first argued for that day.
- Matching: you get a line waiting on the other side: the ruler's first, then of someone whose screen is on, then the one waiting longest. Never your own, never someone you argued with on that topic that day, reported that day, or blocked (either way, for good). The line is yours for MEMEOSTAN_HOLD_SECONDS (120), longer while you type; then others get it. Nobody there: you write the opening line and it waits. Two who open on opposite sides at once are joined.
- An argument: lines of 1..140 characters in turns, at most 3 each. It works live and later the same day. At most 5 open per citizen. 40 lines per citizen and 300 per network in 10 minutes.
- It ends after 3 lines each; when someone concedes (the other wins at once, no judges); when someone leaves (no winner, not judged); after MEMEOSTAN_SILENCE_MINUTES (30) without a new line or with the day, if both have spoken. A line nobody answered just waits, until the day ends.
- Judges: anyone but the two, once per argument, final, at most 30 per hashed IP per argument; also without having voted, from a shared link. Who is ahead is shown only to those who judged and to the two. Results in words: true counts, percentages from 10 judges up. Order: today's with fewer than 5 judges, latest first, then the rest of today's, then the two days before; not the same topic twice in a row if there is another.
- A win needs at least 3 judges and a majority. It can change hands with later judges; on an even count whoever had it keeps it. At most one win per opponent per day. Verdicts after midnight still count for the two of them, not for the throne.
- Titles by wins that day: Citizen, Troublemaker (1), Orator (2), Minister (4). Heir to the throne: the leading rebel, or of all voters while the throne is empty. Ruler, with a crown.
- Day end, if the day's law was the ruler's: more Rebel than Obey with at least MEMEOSTAN_MIN_VOTES (default 3) votes and the ruler falls. A tie or fewer votes and they stay.
- A ruler who had a full day and wrote nothing for the next loses the throne ("fell asleep").
- Succession after a revolt: the rebel with the most wins on any topic; ties go to the higher share of judges in all their arguments, then to whoever got there first. After a sleep or with an empty throne: the same among all voters. Nobody with a win: a random voter of that day, either side. No voters: empty throne. Never the ruler who just lost it. The new ruler's first day is under a palace law, so they are safe that day.
- No terms: "day N of their rule". Nothing on screen may suggest that one side has better odds than these rules give it.
- Reactions: 😂 👑 🍅 on an argument you judged, one per citizen, changeable, 60 per citizen in 10 minutes. Both see who sent it. Verdicts never say whose they are.
- News: an answer, a concession, a goodbye, "the country is judging", the result and reactions reach you within seconds, and so does every argument that just ended and needs judges.
- Everything is public. No private messages. Slurs, links, handles, emails and phone numbers are refused in lines and laws; abusive words also in laws.
- Reports: one per citizen and item, on arguments and waiting lines. 3 citizens on 3 networks hide one for everyone, and it counts for nothing. The law in force is flagged instead. What an admin restores can't be hidden by reports again.
- Admin (ADMIN_KEY; disabled if unset): crown the calling browser, stats, list reported, delete, restore. Crowning takes effect at once, keeps today's law and votes, and that day does not count as a full day.
- No fake players, bot replies or invented numbers. No counters of who is online, streaks, leaderboards, followers or push notifications. "Here now" is shown only inside an argument, about the other person. No LLM calls.
- Behind Caddy the client IP is the LAST entry of X-Forwarded-For.

## How a day turns
`g_throne` has one document per day: the ruler, the law, and how the day before ended. The first read of a day settles the last known day and inserts the next document. `_id` is the day, so of many simultaneous requests one result is stored and all read it. Missed days are settled one by one.
Votes are in `g_ballots` (`_id` = day + citizen). Arguments are in `g_fights`, one document each with its lines; every step is one conditional update on that document, so two people can never take the same turn or the same waiting line. Verdicts are in `g_verdicts` (`_id` = argument + citizen), then `g_reactions`, `g_blocks` and `g_reports`. Silence is settled by whoever reads next. News is not stored: `feed.ts` reads it from the arguments, by index, since the time of the last answer. Votes and verdicts take a numbered slot per network under a unique index, which holds the limit under load.

## Data from before
No migration to run. With no `g_throne` yet, the first read makes today's document from the newest `g_reigns` entry: that ruler stays and keeps the start date of their rule. What a ruler wrote for today or tomorrow stands; otherwise today gets a palace law. That day is not a full day, so the ruler cannot fall asleep until the end of the next one. Old players keep their name and get a face from their id. Old memes open at /m/[id], read-only. `g_reigns` is never written again.

## Screen (phone first, 390x844)
1. One-line header: your name and face (opens the citizen sheet: face, new name, days here, arguments won, times you ruled), your title, and Help.
2. Returning visitor: small card with how yesterday ended. If they are the ruler, instead: "You are the ruler", with the form for tomorrow's law. On the day they win it fills the screen.
3. Today's law, very large, with its maker's face. OBEY and REBEL, both visible without scrolling. "It's a vote. Nobody checks if you obey." What is at stake. Countdown.
4. After voting: the stamp and the split at full size, and right below it a stranger's opening line, big, with face, name and side, and a box "Answer them". The ruler's line is on purple, with a crown: "The ruler defends this law". Nobody there: "Say why you rebel. The next loyalist will answer you." Beside the box: "Everyone can read this."
5. The argument: bubbles in the colour of each side, the box when it is your turn, else "is typing", "is thinking" or "is away and can answer later today". "You win this one" asks for a second tap, like leaving. Asked every 1.5 seconds while it is open.
6. In between, judging: one card with both names and the whole argument, the two buttons always in reach. After the tap a stamp, the result in words and a bar, and one big Next exactly where the buttons were, then the reactions. A tap elsewhere on the card or a swipe also goes on; taps in the first 0.45 s do not. Cards are fetched ahead and verdicts saved behind; what fails is sent again. With reduced motion, no animation and no vibration.
7. "Pick another fight": today's topics with Obey and Rebel on each, and how many wait on the other side.
8. Below: what the next win brings ("1 more win and you are an Orator"), your arguments of the day with whose turn it is, and today's law as one slim line; a tap opens the countdown, when to come back in local time and in this same browser, and Share. Then the ruler, day N, and the last three changes on the throne.
   News drops in at the top of the screen wherever you have scrolled, one line at a time; a tap opens the argument. Asked every 4 seconds while the page is visible; the rest of the page every 30.
   On arrival: the argument where it is your turn, else today's law if you have not argued yet, else judging.

One card style, two fonts, readable body text, targets >=44px.

## Share
Today's law: /?d=<day>. An argument: /a/[id], where a newcomer can judge with one tap. Text: both names, the topic and "Who won?". Preview image: the topic and the first line of each. Never the split or who is ahead.
Share buttons use the share sheet, else copy the text and link ("Link copied"), else show the link as selectable text.

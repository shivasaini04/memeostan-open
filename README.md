# Memeostan

**Pick a side on today's silly law. Argue with someone who picked the other side, three lines each.
The country decides who won. Win, and you rise to the throne.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One law a day, one tap.** Obey or rebel. The split is shown after you vote.
- **Argue with a stranger** from the other side, three lines each, live or later the same day.
- **The country judges.** Read an argument, tap the winner, see what the others think. 3 judges and a majority decide.
- **Pick another fight:** five side topics a day besides the law.
- **Wins bring titles** for the day: Troublemaker, Orator, Minister, Heir to the throne.
- **The ruler falls** when more people rebel than obey (3 votes or more). The rebel with the most wins takes the throne and writes the next law.
- **No law, no throne:** a ruler who writes nothing falls asleep.

Everyone you meet is a real visitor: no bots, no invented numbers. Everything is public, there are no private messages.
No passwords, emails or coins. A random cookie remembers your browser.
No AI model is called at runtime.

## Run it locally

Needs Node.js 22.12+ (or 24+) and MongoDB.

```sh
npm ci
docker compose up -d            # MongoDB on 127.0.0.1:27017
cp .env.example .env.local
npm run dev                     # http://localhost:3000
```

For a demo day in full swing, set `MONGODB_URI=mongodb://127.0.0.1:27017/memeostan_dev` in `.env.local` and run
`node scripts/seed-demo.mjs`. It resets that database, and refuses any other.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Database connection |
| `MEMEOSTAN_PUBLIC_URL` | Public address, for share links and the same-origin check |
| `ADMIN_KEY` | Enables the admin API; leave empty to disable it |
| `MEMEOSTAN_IP_SALT` | Random secret for hashing visitor IPs |
| `MEMEOSTAN_MIN_VOTES` | Votes needed in a day before a ruler can be voted out (default 3) |
| `MEMEOSTAN_SILENCE_MINUTES` | An argument with no new line for this long is over (default 30) |
| `MEMEOSTAN_HOLD_SECONDS` | How long a waiting line is kept for the person who was shown it (default 120) |
| `MEMEOSTAN_LIVE_SECONDS` | How long after their last sign of life someone counts as "here now" (default 12) |

## Admin

`POST /api/admin` with the header `x-admin-key` and a JSON body:

| Body | Effect |
| --- | --- |
| `{"op":"crown"}` | Makes the calling browser the ruler. Vote first, then run it from that browser. |
| `{"op":"stats"}` | Visitors, voters, returning voters, arguers, judges and shares per day |
| `{"op":"reported"}` | Reported arguments and laws, with their `kind` and `id` |
| `{"op":"delete","kind":"fight","id":"…"}` | Deletes it for good. `kind` is `fight` (an argument or a waiting line) or `today` (the law in force, which becomes a palace law) |
| `{"op":"restore","kind":"fight","id":"…"}` | Shows it again. Reports can no longer hide it |
| `{"op":"delete","memeId":"…"}` | Removes a meme from the first version of the game |

Reports from 3 citizens on 3 networks hide an argument or a waiting line. The law in force is only flagged, so check `reported` daily.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/a/[id]/` | Share page and preview image of each finished argument |
| `src/app/m/[id]/` | Memes from the first version, so that old links still open |
| `src/lib/game/` | Laws, votes, the throne, reports, limits and storage |
| `src/lib/game/fights.ts`, `judging.ts`, `standings.ts` | Arguments: matching and lines, judges, wins and titles |
| `src/lib/game/timing.ts` | Every waiting time, in one place |
| `src/lib/game/topics.ts`, `laws.ts` | The palace's texts: side topics, and laws for a day without a ruler's |
| `src/app/api/` | JSON API |

Days are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

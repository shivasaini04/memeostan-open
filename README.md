# Memeostan

**Pick a side on today's silly law. Beat the other side's line with one comeback.
Strangers judge whose is funnier, and the funniest rebel can take the throne.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One law a day, one tap.** Obey or rebel. The split is shown after you vote.
- **One line to beat.** The other side says something, the same to everybody. Your comeback: 100 characters.
- **Which is funnier?** Two comebacks to one line, no names. Tap one, then see who wrote them and what the others think.
- **Judging helps you:** while others are judging, judge 3 and yours goes to the front of the queue.
- **Lost?** You see the comeback that beat yours, and the one you beat.
- **Five side laws a day**, with a line for each side.
- **Every duel won is a point** for the day's titles: Troublemaker, Orator, Minister, Heir to the throne.
- **Argue live** for three lines each, if someone from the other side is there at that moment and says yes.
- **The ruler falls** when more people rebel than obey (3 votes or more). The funniest rebel takes the throne and writes the next law.
- **No law, no throne:** a ruler who writes nothing falls asleep.

In a small country the palace jester fills up the duels with jokes by the makers, always labelled, never ranked. Everyone else is a real visitor: no bots, no invented numbers. Everything is public, there are no private messages.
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
| `MEMEOSTAN_SILENCE_SECONDS` | A live argument without a new line for this long is over (default 60) |
| `MEMEOSTAN_ASK_SECONDS` | How long someone can say yes to a live argument (default 25) |
| `MEMEOSTAN_LIVE_SECONDS` | How long after their last sign of life someone counts as here (default 15) |

## Admin

`POST /api/admin` with the header `x-admin-key` and a JSON body:

| Body | Effect |
| --- | --- |
| `{"op":"crown"}` | Makes the calling browser the ruler. Vote first, then run it from that browser. |
| `{"op":"stats"}` | Visitors, returning visitors, visitors from X, voters, returning voters, writers, judges, arguers and shares per day |
| `{"op":"reported"}` | Reported comebacks, arguments and laws, with their `kind` and `id` |
| `{"op":"recent"}` | The latest 100 comebacks and 50 arguments, with names, `kind` and `id` |
| `{"op":"hide","kind":"comeback","id":"…"}` | Takes it off every screen at once; `restore` undoes it. `kind` is `comeback` or `fight` |
| `{"op":"rename","name":"Soggy Goose 54"}` | Gives whoever has this name another one, everywhere |
| `{"op":"delete","kind":"comeback","id":"…"}` | Deletes it for good. `kind` is `comeback`, `fight` (a live argument) or `today` (the law in force, which becomes a palace law; the comebacks to it go too) |
| `{"op":"restore","kind":"comeback","id":"…"}` | Shows it again. Reports can no longer hide it |
| `{"op":"delete","memeId":"…"}` | Removes a meme from the first version of the game |

```sh
curl -sS https://memeostan.xyz/api/admin -H "x-admin-key: $ADMIN_KEY" -H "content-type: application/json" -d '{"op":"reported"}'
```

Reports from 3 citizens on 3 networks hide a comeback or an argument. The law in force is only flagged, so check `reported` daily.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/c/[id]/` | Share page of two comebacks. `src/app/LawImage.tsx` draws the preview images |
| `src/app/m/[id]/` | Memes from the first version, so that old links still open |
| `src/lib/game/` | Laws, votes, the throne, reports, limits and storage |
| `src/lib/game/comebacks.ts`, `judging.ts`, `standings.ts` | Comebacks, which two meet next, verdicts, points and ranks |
| `src/lib/game/fights.ts` | Live arguments |
| `src/lib/game/shared.ts` | What every screen asks for, kept in memory for a moment |
| `src/lib/game/timing.ts` | Every waiting time, in one place |
| `src/lib/game/palace.ts` | The palace's texts: laws, both lines for each, and the jester's comebacks |
| `src/app/api/` | JSON API |

Days are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

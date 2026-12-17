# Memeostan

**A country where nobody knows who you are in real life. The ruler makes one law a day, and everyone
votes obey or rebel. If rebels win, the best rival law takes the throne. It could be yours.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One law a day, one tap.** Obey or rebel. The split is shown after you vote.
- **Then the stack.** Judge strangers' laws with the same tap, see what others made of them, react and reply.
- **Write your own law**, once a day. It reaches every open screen in seconds, and their verdicts drop in while you play.
- **The ruler falls** when more people rebel than obey (3 votes or more). A tie keeps them.
- **The best liked law wins:** it is tomorrow's law, and its writer is the new ruler. No good law? A random voter.
- **The ruler writes** tomorrow's law. No law, and they fall asleep and lose the throne.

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

## Admin

`POST /api/admin` with the header `x-admin-key` and a JSON body:

| Body | Effect |
| --- | --- |
| `{"op":"crown"}` | Makes the calling browser the ruler. Vote first, then run it from that browser. |
| `{"op":"stats"}` | Visitors, voters, returning voters, judges, writers, repliers and shares per day |
| `{"op":"reported"}` | Reported laws and replies, with their `kind` and `id` |
| `{"op":"delete","kind":"law","id":"…"}` | Deletes it for good. `kind` is `law`, `reply` or `today` (the law in force, which becomes a palace law) |
| `{"op":"restore","kind":"law","id":"…"}` | Shows it again. Reports can no longer hide it |
| `{"op":"delete","memeId":"…"}` | Removes a meme from the first version of the game |

Reports from 3 citizens on 3 networks hide a law or reply. The law in force is only flagged, so check `reported` daily.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/l/[id]/` | Share page and preview image of each law |
| `src/app/m/[id]/` | Memes from the first version, so that old links still open |
| `src/lib/game/` | Laws, votes, the stack, the throne, reports, limits and storage |
| `src/lib/game/filler.ts`, `laws.ts` | The palace laws: for the stack, and for a day without a ruler's law |
| `src/app/api/` | JSON API |

Days are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

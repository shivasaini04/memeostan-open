# Memeostan

**A random person rules the internet and makes one law a day. Everyone votes obey or rebel.
If rebels win, the ruler is out, and the next ruler could be you.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One law a day.** "You must show your partner your phone."
- **One tap.** Obey or rebel, once a day. The split is shown after you vote.
- **The ruler falls** when more people rebel than obey (3 votes or more). A tie keeps them.
- **The next ruler** is picked at random from everyone who voted that day, whichever side they took.
- **The ruler writes** tomorrow's law. No law, and they fall asleep and lose the throne.
- **Memes are optional.** After voting, post one to defend your side. They never affect the throne.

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
| `{"op":"delete","memeId":"…"}` | Removes a meme and its votes |
| `{"op":"stats"}` | Visitors, voters, returning voters, posters, returning posters and shares per day |

`{"op":"seed"}` (multipart: `name`, `caption`, `image`, optional `side`: `obey` or `rebel`) posts a meme from an "official" character.
Official memes are labelled. They are opinions, not votes.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/m/[id]/` | Share page and preview card for each meme |
| `src/lib/game/` | Laws, votes, the throne, limits and storage |
| `src/app/api/` | JSON API |

Days are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

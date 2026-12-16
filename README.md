# Memeostan

**A meme country: the best meme takes the throne, and the ruler makes the laws.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One law a day.** "Every meme must mention potato." "The letter E is banned."
- **Post a meme.** The police read your caption and stamp it `COMPLIED` or `GUILTY`. Both can be shared.
- **The crown.** The most upvoted meme of the week makes its author ruler, and that meme becomes the flag.
- **The ruler decrees** tomorrow's law. Without a ruler, the palace picks one from a prepared list.
- **Revolution.** Upvotes on guilty memes weaken the ruler. At zero, the throne falls.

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
| `MEMEOSTAN_REVOLT_VOTES` | Upvotes needed to overthrow the ruler (default 10) |

## Admin

`POST /api/admin` with the header `x-admin-key` and a JSON body:

| Body | Effect |
| --- | --- |
| `{"op":"crown"}` | Makes the calling browser the ruler. Post a meme first, then run it from that browser. |
| `{"op":"delete","memeId":"…"}` | Removes a meme and its votes |
| `{"op":"stats"}` | Visitors, posters, returning posters and shares per day |

`{"op":"seed"}` (multipart: `name`, `caption`, `image`) posts a meme from an "official" character.
Official memes are labelled and can never win the crown.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/m/[id]/` | Share page and preview card for each meme |
| `src/lib/game/` | Laws, police, crown, revolution, limits and storage |
| `src/app/api/` | JSON API |

Days and weeks are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

# Memeostan

**A meme country: the best meme takes the throne, and the ruler makes the laws.**

**[Play at memeostan.xyz](https://memeostan.xyz)** · no sign-up

![Memeostan on a phone](docs/screenshot.png)

## How it works

- **One decree a day.** "Everyone must praise the Royal Goat."
- **Post a meme and pick a side.** Obey or rebel: it is stamped `LOYAL` or `REBEL`.
- **The crown.** The most upvoted meme of the week makes its author ruler, and that meme becomes the flag.
- **The ruler writes** tomorrow's decree. Without one, the palace picks from a prepared list.
- **Loyalists vs Rebels.** Upvotes pull the bar. When rebels lead by enough, the ruler falls.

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
| `MEMEOSTAN_REVOLT_VOTES` | Rebel lead in upvotes that overthrows the ruler (default 3) |

## Admin

`POST /api/admin` with the header `x-admin-key` and a JSON body:

| Body | Effect |
| --- | --- |
| `{"op":"crown"}` | Makes the calling browser the ruler. Post a meme first, then run it from that browser. |
| `{"op":"delete","memeId":"…"}` | Removes a meme and its votes |
| `{"op":"stats"}` | Visitors, posters, returning posters and shares per day |

`{"op":"seed"}` (multipart: `name`, `caption`, `image`, optional `side`: `loyal` or `rebel`) posts a meme from an "official" character.
Official memes are labelled and can never win the crown.

## Code

| Path | What is there |
| --- | --- |
| `src/app/page.tsx`, `src/components/game/` | The one screen |
| `src/app/m/[id]/` | Share page and preview card for each meme |
| `src/lib/game/` | Decrees, sides, crown, revolution, limits and storage |
| `src/app/api/` | JSON API |

Days and weeks are UTC. The full rules are in [docs/ONE_SCREEN_SPEC.md](docs/ONE_SCREEN_SPEC.md).

## Checks

```sh
npm test            # needs MongoDB; uses only the memeostan_test database
npm run typecheck
npm run build
```

[Deploying](deploy/DEPLOY.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · MIT [license](LICENSE)

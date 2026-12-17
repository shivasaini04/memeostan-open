# Deploying Memeostan

A Node.js 22.12+ server, a private MongoDB and an HTTPS proxy.

1. `npm ci && npm run build`
2. Set `MONGODB_URI`, `MEMEOSTAN_PUBLIC_URL`, `ADMIN_KEY` and `MEMEOSTAN_IP_SALT`
   (use long random values; see `.env.example`).
3. `npm run start -- -H 127.0.0.1 -p 3000` behind the proxy.

`memeostan.service` assumes a `memeostan` user, a checkout at `/srv/memeostan`, variables in
`/etc/memeostan/env` (mode 0600) and `mongod.service`. `memeostan.caddy` is a Caddy site block.

- Expose only the proxy. The identity cookie is HTTPS-only in production.
- Run one server process: what all screens share is kept in its memory for a second or two.
- The proxy must append the client IP to `X-Forwarded-For` (Caddy does); rate limits use the last entry.
- To update, build in a new release directory, point the service at it and restart.
  Keep the previous release for rollback.

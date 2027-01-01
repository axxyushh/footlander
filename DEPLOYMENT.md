# Deployment

Footlander needs four things: the web app, one worker, PostgreSQL 15+ and Redis 6.2+ with `maxmemory-policy noeviction`.

The worker is a long-running process and live pages hold connections open. A container host suits both. On a serverless host, run the worker elsewhere; live pages will fall back to polling when the platform closes their stream.

## Whole product in containers

```bash
docker compose --profile app up --build
docker compose --profile app run --rm worker npm run ingest -- fjelstul openfootball
```

The compose file is for trying the product: its database password is public. For production, build the images and supply your own services.

| Image target | Runs |
|---|---|
| `web` | The site on port 3000, with a health check |
| `tools` | The worker by default; also migrations, imports and licence checks |

`NEXT_PUBLIC_*` values are compiled into the browser code, so pass them as build arguments.

These images were written and reviewed, but not built on the machine that produced this repository. The `image` job in CI builds the `web` target.

## Environment

`.env.example` explains every variable. For production:

| Variable | Web | Worker | Value |
|---|---|---|---|
| `APP_ENV` | yes | yes | `production` |
| `DATABASE_URL`, `REDIS_URL` | yes | yes | Your services |
| `NEXT_PUBLIC_SITE_URL` | build and run | yes | `https://your-domain` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | yes (the first at build too) | both or neither | Production Clerk keys |
| `AUTH_DEV_MODE` | `false` | `false` | |
| `ALLOW_NONCOMMERCIAL_DATA` | yes | yes | `true` only if the site earns nothing |
| `FOOTBALL_DATA_KEY` or `API_FOOTBALL_*` | yes | yes | For live scores |
| `SMTP_URL`, `EMAIL_FROM` | yes | yes | For emails. Send from a domain with SPF and DKIM set up |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | yes | first only | Optional |

## Each release

1. Wait for CI to pass.
2. Take a backup: `ops/backup.sh`.
3. `npm run db:migrate`
4. `npm run licences:check`. Do not continue if it fails.
5. Roll out the web app, then the worker.
6. Check `/api/health`, sign in, and open a player and a match.

To roll back, redeploy the previous image. This works only if migrations add before they remove; see DATABASE.md.

## First release

After step 3, load data with the `tools` image, then set up fantasy:

```bash
npm run ingest            # loads what your licence settings allow
npm run fantasy:setup
```

Imports are safe to repeat. After that the worker refreshes the data daily.

## CDN

Put Cloudflare or similar in front.

- Cache `/_next/static/*` and `/flags/*` for a year.
- Respect the origin's headers for `/api/v1/*`. Public reads send `s-maxage`; private ones send `no-store`.
- Do not cache pages. Each carries its own script nonce.
- Turn off buffering for `/api/v1/fixtures/*/stream` and `/api/v1/fixtures/live/stream`.

## Running it

- **Backups:** schedule `ops/backup.sh` daily, copy dumps to another provider, and rehearse a restore every few months.
- **Errors:** set the Sentry DSNs and alert on new issues and failed jobs.
- **Logs:** JSON on standard output. `requestId` matches the `x-request-id` header of the response.
- **Scaling:** add web instances freely; Redis carries live updates to all of them. One worker is enough. Watch `DATABASE_POOL_SIZE` times the number of processes against your database's connection limit.

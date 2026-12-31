# Footlander

**Beyond The Game.** Players, matches, goals, transfers and fantasy football, with every number traced to its source.

Designed and developed by [Ayush Srivastava](https://ayushsrivastava.dev).

## What it does

- **Players:** a searchable catalogue with nine filters and tilting 3D cards. Profiles have a season selector, career history, goals, charts and maps drawn from recorded pitch coordinates.
- **Matches:** a live centre fed by server-sent events, with timelines, line-ups, shot maps, passing networks and win-or-lose momentum where the source records them.
- **Everything around them:** competitions, tables, teams, a goal archive, club changes, player comparison and analytics.
- **For fans:** posts, polls, predictions, moderation, watchlists, notifications and a free fantasy game with private leagues.

When a source does not record something, the page says so. Nothing is estimated to fill a gap.

## Run it locally

You need Node 22.13 or newer and Docker (or your own PostgreSQL 15+ and Redis 6.2+).

```bash
cp .env.example .env
docker compose up -d          # PostgreSQL and Redis
npm install
npm run db:migrate
npm run ingest -- 11footy fjelstul openfootball
npm run fantasy:setup         # Premier League game
npm run dev                   # http://localhost:3000
```

The import needs about 5 minutes. For a quick look, replace it with `npm run db:seed:demo`: a small fictional league, labelled as demo data on every page that shows it.

To load pitch maps and women's football as well, run `npm run ingest -- statsbomb` (roughly 1 GB of downloads). Its licence allows local research only; see [DATA_SOURCES.md](DATA_SOURCES.md).

`npm run ingest` with no names loads every source that your settings allow.

### See the live match centre without an API key

```bash
npm run worker                # terminal 1
npm run replay                # terminal 2, prints the match address
```

This plays a finished match through the real live pipeline. The page is labelled "Replay, not live".

### Sign in

`AUTH_DEV_MODE=true` gives you a local sign-in with any name and no password. Set the two Clerk keys to use real accounts instead. Make yourself an administrator with `npm run admin:grant -- your_handle`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop, build, serve |
| `npm run lint` / `typecheck` | ESLint, TypeScript |
| `npm test` | Unit tests |
| `npm run test:integration` | API, import, live and fantasy tests against `footlander_test` |
| `npm run test:e2e` | Browser tests against a build and `footlander_demo` |
| `npm run worker` | Live polling, imports, reminders, fantasy scoring |
| `npm run ingest -- <source…>` | Import `11footy`, `statsbomb`, `fjelstul`, `openfootball` or `all` |
| `npm run replay -- [matchId] [--speed 15]` | Replay a finished match |
| `npm run licences:check` | Fail if loaded data may not be used in this environment |
| `npm run admin:grant -- <handle> [role]` | Change a role |
| `npm run db:migrate` / `db:migrate:dev` / `db:studio` | Apply, create, browse |

`docker compose` creates both test databases the first time it starts. Before the first browser test, run `DATABASE_URL=postgresql://footlander:footlander@localhost:5432/footlander_demo npm run db:migrate`, `npm run build` and `npx playwright install chromium`.

## Known limitations

- **Live scores need an API-Football key (the free plan works, slowly).** The adapter follows the published documentation but has never been run with a real key.
- **Clerk, Sentry and the container images are configured but untested** with real accounts or a Docker daemon.
- **No photographs, club badges, transfer fees, rumours or player ratings.** No open source licenses them, so drawn shirts and shields stand in. The tables for fees and values exist and stay empty until a licensed provider fills them.
- **Coverage is uneven.** The top five European leagues, the Champions League, men's internationals and World Cups are deep. Pitch coordinates cover 342 matches. Women's club football comes only from StatsBomb.
- **Club changes are observed, not announced.** They come from a player's club changing between seasons, so they carry no fee or exact date.
- **Notifications appear in the app only.** There is no email or push delivery.
- **Possible duplicate players are listed for administrators,** but merging them has no button yet.
- **No file uploads,** so no object storage is wired up. Raw provider files stay in `DATA_DIR`.

## Documentation

[Architecture](ARCHITECTURE.md), [database](DATABASE.md), [API](API.md), [data sources and licences](DATA_SOURCES.md), [security](SECURITY.md), [deployment](DEPLOYMENT.md), [contributing](CONTRIBUTING.md), [changelog](CHANGELOG.md).

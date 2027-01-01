# Footlander

**Beyond The Game.** Players, matches, goals, transfers and fantasy football, with every number traced to its source.

Designed and developed by [Ayush Srivastava](https://ayushsrivastava-kappa.vercel.app/).

## What it does

- **Players:** a searchable catalogue with nine filters and tilting 3D cards. Profiles have a season selector, career history, goals, charts and maps drawn from recorded pitch coordinates.
- **Matches:** a live centre fed by server-sent events, with timelines, line-ups, shot maps, passing networks and win-or-lose momentum where the source records them.
- **Everything around them:** competitions, tables, teams, a goal archive, club changes, player comparison and analytics.
- **For fans:** posts, polls, predictions, moderation, watchlists, notifications, and emails at kick-off and full time for the matches you choose.
- **Fantasy:** a free game for each of the five big leagues, with past seasons scored from real matches, form, and provisional points while matches are played.

When a source does not record something, the page says so. Nothing is estimated to fill a gap.

## Run it locally

You need Node 22.13 or newer and Docker (or your own PostgreSQL 15+ and Redis 6.2+).

```bash
cp .env.example .env
docker compose up -d          # PostgreSQL and Redis
npm install
npm run db:migrate
npm run ingest -- 11footy fjelstul openfootball
npm run fantasy:setup         # five league games and past seasons
npm run dev                   # http://localhost:3000
```

The import needs about 5 minutes. For a quick look, replace it with `npm run db:seed:demo`: a small fictional league, labelled as demo data on every page that shows it.

To load pitch maps and women's football as well, run `npm run ingest -- statsbomb` (roughly 1 GB of downloads). Its licence allows local research only; see [DATA_SOURCES.md](DATA_SOURCES.md).

`npm run ingest` with no names loads every source that your settings allow.

**Already have PostgreSQL on this computer?** Skip Docker and run `npm run local`. It stops a stuck dev server for this folder, creates the database if it is missing, applies migrations, loads data into an empty database and starts the site. It never deletes or overwrites data. Redis is optional for browsing; the worker needs it.

**Using a hosted database such as Neon?** Put its direct (not pooled) address in `DATABASE_URL`, run `npm run dev` and open the site. While the database is empty, a setup page creates the tables and imports the data with one button. It exists only under `next dev`.

### See the live match centre without an API key

```bash
npm run worker                # terminal 1
npm run replay                # terminal 2, prints the match address
```

This plays a finished match through the real live pipeline. The page is labelled "Replay, not live".

### Emails

Sign-up codes come from Clerk. Everything else needs `SMTP_URL` and `EMAIL_FROM` in `.env`. Then open a match, press Watch, and say yes. To see the designs without sending anything, run the site and open `/api/v1/dev-mail?template=kickoff` (or `fulltime`, `welcome`).

Kick-off emails work without a score provider, timed by the fixture list. Full-time emails need one of the keys above. Emails are sent by the worker, so they go out only while it is running.

### Sign in

Visitors see live scores on the landing page. Everything else needs an account.

`AUTH_DEV_MODE=true` gives you a local sign-in with any name and no password. Set the two Clerk keys to use real accounts instead. Make yourself an administrator with `npm run admin:grant -- your_handle`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | The site and its worker together. Add `-- --no-worker` for the site alone |
| `npm run build` / `start` | Build, serve |
| `npm run lint` / `typecheck` | ESLint, TypeScript |
| `npm test` | Unit tests |
| `npm run test:integration` | API, import, live and fantasy tests against `footlander_test` |
| `npm run test:e2e` | Browser tests against a build and `footlander_demo` |
| `npm run worker` | Live polling, imports, reminders, fantasy scoring |
| `npm run ingest -- <source…>` | Import `11footy`, `statsbomb`, `fjelstul`, `openfootball`, `wikimedia` (photos), `wikipedia` (club histories and titles), `careers` (players' whole careers), `thesportsdb` (badges) or `all` |
| `npm run replay -- [matchId] [--speed 15]` | Replay a finished match |
| `npm run licences:check` | Fail if loaded data may not be used in this environment |
| `npm run admin:grant -- <handle> [role]` | Change a role |
| `npm run db:migrate` / `db:migrate:dev` / `db:studio` | Apply, create, browse |

`docker compose` creates both test databases the first time it starts. Before the first browser test, run `DATABASE_URL=postgresql://footlander:footlander@localhost:5432/footlander_demo npm run db:migrate`, `npm run build` and `npx playwright install chromium`.

## Known limitations

- **Live scores need a key.** football-data.org is free and covers the current season with slightly delayed scores, without scorers or line-ups. API-Football adds those, but its free plan may leave out the current season. Both adapters follow the published documentation and have never been run with a real key.
- **Live fantasy points need line-ups,** so they appear only with a paid API-Football plan.
- **Sentry and the container images are configured but untested** with a real account or a Docker daemon.
- **Photos only where a free licence exists.** They come from Wikimedia Commons, for adults only; a drawn shirt stands in for everyone else. Transfer fees, rumours and ratings have no open source.
- **Club badges are for development until you connect a source for production.** See DATA_SOURCES.md. The tables for fees and values exist and stay empty until a licensed provider fills them.
- **Coverage is uneven.** The top five European leagues, the Champions League, men's internationals and World Cups are deep. Pitch coordinates cover 342 matches. Women's club football comes only from StatsBomb.
- **Club changes are observed, not announced.** They come from a player's club changing between seasons, so they carry no fee or exact date.
- **No push notifications.** Emails cover kick-offs, results and a welcome.
- **Possible duplicate players are listed for administrators,** but merging them has no button yet.
- **No file uploads,** so no object storage is wired up. Raw provider files stay in `DATA_DIR`.

## Documentation

[Architecture](ARCHITECTURE.md), [database](DATABASE.md), [API](API.md), [data sources and licences](DATA_SOURCES.md), [security](SECURITY.md), [deployment](DEPLOYMENT.md), [contributing](CONTRIBUTING.md), [changelog](CHANGELOG.md).

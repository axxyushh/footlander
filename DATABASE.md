# Database

PostgreSQL 15 or newer, through Prisma 7. `prisma/schema.prisma` is the source of truth: 47 models.

| Area | Models |
|---|---|
| Provenance | `DataProvider`, `ExternalMapping`, `IdentityCandidate`, `RawSnapshot`, `SyncRun` |
| Football | `Competition`, `Season`, `Team`, `TeamSeason`, `Player`, `PlayerTeamHistory`, `Achievement` |
| Matches | `Fixture`, `FixtureTeamStats`, `MatchEvent`, `MatchAction`, `Goal` |
| Statistics | `PlayerSeasonStats`, `PlayerMatchStats` |
| Market | `Transfer`, `MarketValue` |
| Accounts | `User`, `Watchlist`, `WatchlistItem`, `Notification`, `NotificationPreference`, `EmailMessage`, `AuditLog` |
| Community | `Post`, `PollOption`, `PollVote`, `Comment`, `Reaction`, `Follow`, `Block`, `Report` |
| Fantasy | `FantasyGame`, `FantasyGameweek`, `FantasyPlayer`, `FantasyTeam`, `FantasyPick`, `FantasyTransfer`, `FantasyPoint`, `FantasyTeamScore`, `FantasyLeague`, `FantasyLeagueMember`, `PlayerFantasySeason` |

```mermaid
erDiagram
  Competition ||--o{ Season : has
  Season ||--o{ TeamSeason : table
  Team ||--o{ TeamSeason : finishes
  Season ||--o{ Fixture : contains
  Team ||--o{ Fixture : plays
  Fixture ||--o{ MatchEvent : timeline
  Fixture ||--o{ MatchAction : coordinates
  Fixture ||--o{ Goal : goals
  Player ||--o{ Goal : scores
  Player ||--o{ PlayerSeasonStats : totals
  Player ||--o{ PlayerMatchStats : lines
  Fixture ||--o{ PlayerMatchStats : lines
  DataProvider ||--o{ ExternalMapping : identifies
  FantasyGame ||--o{ FantasyTeam : entered
  FantasyTeam ||--o{ FantasyPick : squad
  FantasyPlayer ||--o{ FantasyPoint : ledger
```

## Conventions

- Football records keep the provider that supplied them, and demo records are flagged `isDemo`.
- Pitch coordinates are metres on a 105 by 68 pitch. The acting team attacks towards x = 105.
- Times are UTC. `kickoffExact` is false when a source gives only the date.
- Name search uses trigram indexes, so the `pg_trgm` extension must be allowed. The first migration creates it.

## Migrations

```bash
npm run db:migrate                          # apply; safe to repeat, use this in production
npm run db:migrate:dev -- --name add_thing  # create one after editing the schema
```

Never edit a production schema by hand. CI fails if the schema and the migrations disagree. Prefer adding first and removing in a later release, so the previous version keeps working during a rollout.

## Backups

`ops/backup.sh` writes a compressed dump, checks that it can be read, and deletes dumps older than `KEEP_DAYS`. Restore into an empty database:

```bash
pg_restore --no-owner --dbname "$DATABASE_URL" footlander-….dump
```

Managed hosts usually add point-in-time recovery; turn it on as well.

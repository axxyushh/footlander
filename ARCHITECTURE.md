# Architecture

Footlander is one Next.js application and one background worker, sharing PostgreSQL and Redis.

```mermaid
flowchart LR
  subgraph Sources
    D[Open datasets]
    A[API-Football]
    R[Replay of a finished match]
  end
  D --> I[Importers]
  I --> P[(PostgreSQL)]
  A --> W[Worker, BullMQ]
  R --> W
  W -- applySnapshot --> P
  W -- publish --> Q[(Redis)]
  Q -- one subscriber per process --> N[Next.js]
  P --> N
  N -- pages, JSON, SSE --> B[Browser]
```

## Code map

| Path | Contents |
|---|---|
| `src/app` | Pages, and the API under `api/v1` |
| `src/components` | Interface, grouped by feature |
| `src/lib` | Code safe for browser and server: metrics, formatting, environment parsing |
| `src/server/queries` | Every database read a page or endpoint uses |
| `src/server/providers` | Provider registry, licences, competition list, API-Football adapter |
| `src/server/ingest` | Importers, identity resolution, tables, derived statistics |
| `src/server/live` | Snapshot reconciliation, event bus, SSE, replay |
| `src/server/fantasy`, `community`, `notifications` | Domain services |
| `src/worker` | Scheduled and queued jobs |

Pages call `server/queries` directly. The browser calls `/api/v1`. Both use the same functions, so they cannot disagree.

## Decisions

**Providers never touch pages.** Importers turn each source into Footlander's own records. Adding a provider means an entry in `providers/registry.ts` (licence, priority, attribution) and an importer or live adapter.

**Identity is settled once.** `ingest/identity.ts` scores a name, birth date and nationality. A score of 0.85 or more merges. From 0.6, or when two candidates are nearly equal, a person decides. The same shirt number, team and match is accepted as evidence for nicknames. `ExternalMapping` remembers the result, so re-imports are stable.

**A fixed order settles conflicts.** Each provider has a priority. A lower one fills gaps and never overwrites a higher one.

**Missing is not zero.** Metrics are optional everywhere. A total built from partly recorded matches is marked partial, and no per-90 rate is shown for it. Expected goals appear only when at least 90% of shots were rated.

**Live updates are idempotent.** `applySnapshot` locks the match row, ignores stale or already finished snapshots, matches events it has seen, and voids events the provider withdraws. Only then does it publish. A browser that loses its stream falls back to polling.

**Fantasy points are a ledger.** Rows are only added. The unique key makes re-scoring harmless, and a corrected statistic adds a reversal row.

**Redis is optional on one machine.** Without it, caching is off, rate limits count per process, pages refresh instead of streaming, and the worker runs its jobs on timers. Replays and several workers need it.

**Emails go through an outbox.** An event writes one row per reader, and a unique key stops a second. The worker sends the rows, retries failures, and drops what is too late to be useful. Addresses are read from Clerk when sending and never stored.

**Pages render per request.** A nonce-based content policy needs it. Expensive reads are cached in Redis and discarded when data changes; open API responses carry CDN lifetimes, and members-only ones are never shared.

## Worker jobs

| Job | When | Does |
|---|---|---|
| `live` | Every 15 s or slower, to fit `API_FOOTBALL_DAILY_LIMIT` | Polls only while a match is near or in play |
| `schedule` | At start, then 04:15 UTC daily | Fixture list from the live provider |
| `datasets` | 05:40 UTC daily | Refreshes openfootball, and 11footy where licensed |
| `reminders` | Every minute | Kick-off notices for watched matches |
| `fantasy` | Every 15 minutes | Scores finished matches |
| `mail` | Every 15 s | Sends waiting emails |
| `photos` | Weekly | Looks for new player photos |
| `replay` | On request | Plays a finished match |

Failed jobs retry four times with growing delays, then stay in the queue's failed list and go to Sentry.

## Interface

Tailwind CSS 4 tokens live in `src/app/globals.css`. Controls follow shadcn/ui conventions on Radix primitives. Profile cards use React Three Fiber, loaded only when visible, with a drawn fallback for reduced motion or missing WebGL.

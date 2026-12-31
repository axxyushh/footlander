# Data sources

Every record names its source, and `/data-sources` in the app shows what is loaded. This page is a plain reading of the licences, not legal advice.

## Status

| Source | Licence | Supplies | Status |
|---|---|---|---|
| [11footy](https://github.com/fm-devlab/11footy-dataset) | CC BY-NC 4.0 | Top five leagues, Champions League, men's internationals | Working. Non-commercial deployments only |
| [StatsBomb Open Data](https://github.com/statsbomb/open-data) | Its own user agreement | Passes, shots and touches with coordinates; women's football | Working. Local research only |
| [Fjelstul World Cup Database](https://github.com/jfjelstul/worldcup) | CC BY-SA 4.0 | Men's World Cups 1930–2022, women's 1991–2019 | Working. Any deployment, with credit and share-alike |
| [openfootball](https://github.com/openfootball/football.json) | CC0 | Fixtures and results | Working. Any deployment |
| [API-Football](https://www.api-football.com) | Paid subscription or free plan | Live scores, events, line-ups, statistics | Written from its documentation. **Never run with a real key** |
| Demo league | Fictional | A sample for tests and first looks | Working, always labelled |

**Considered and not used**

- `salimt/football-datasets`, named in the brief, is published as CC0, but its contents come from Transfermarkt. The publisher may not be able to grant that licence, so none of it is loaded.
- Sportmonks and Sportradar were compared on paper only.

## How licences are enforced

`src/server/providers/registry.ts` gives each source one of three uses:

| Use | Sources | Rule |
|---|---|---|
| Any | Fjelstul, openfootball, API-Football | Always loads |
| Non-commercial | 11footy | Needs `ALLOW_NONCOMMERCIAL_DATA=true` |
| Local research | StatsBomb | Also refused when `APP_ENV=production` |

`npm run licences:check` inspects the database and fails if it holds something this environment may not use. Run it before every release.

Advertising, subscriptions or sponsorship can make a site commercial. Before earning anything from Footlander, set `ALLOW_NONCOMMERCIAL_DATA=false`, start from an empty database, and use a paid provider.

**Credit.** Credits appear on pages and at `/data-sources`. StatsBomb also asks for its logo on published analysis; the logo is not bundled, so add it from its media pack before publishing anything. Adapted Fjelstul data must be shared under the same licence.

## Turning on live scores

1. Create an account at [dashboard.api-football.com](https://dashboard.api-football.com) and copy the key.
2. Put it in `.env` as `API_FOOTBALL_KEY`, and set `API_FOOTBALL_DAILY_LIMIT` to your plan's allowance.
3. Run `npm run worker` and watch its log during a match.
4. Compare one match with another source before trusting it. This is the first real test of the adapter.

At 100 free requests a day, scores refresh about every 16 minutes while matches are on. 7,500 a day allows the fastest rate, every 15 seconds. The free plan may also exclude the current season, so check that first.

Check that your plan permits public display, and that it covers any player photographs or badges you turn on.

## Adding a source

1. Read the licence and record it in the registry, choosing the strictest use that fits.
2. Write an importer in `src/server/ingest` that goes through `IngestStore`, so identities, priorities and provenance are handled for you.
3. Add a fixture-based unit test, then run it twice and confirm the second run changes nothing.

## What is never shown

- Heatmaps or passing maps without recorded coordinates.
- Rumours as transfers. `Transfer.status` separates them, and no source of rumours is connected.
- Fees, market values or ratings that no licensed source supplied.
- Match video. Goals link only to official pages, where a source gives one.

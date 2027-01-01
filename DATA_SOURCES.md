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
| [football-data.org](https://www.football-data.org) | Its terms, free or paid plan | Current-season scores, dates and results for eight of our competitions | Written from its documentation. **Never run with a real key** |
| [Wikimedia Commons](https://commons.wikimedia.org) | Free licences, photo by photo | Player photos | Working. Author and licence are shown with each photo and at `/photo-credits` |
| [Wikipedia](https://en.wikipedia.org) | CC BY-SA 4.0 | Club histories, details and titles | Working. Linked and credited on each club page |
| [TheSportsDB](https://www.thesportsdb.com) | Its terms, free key for development | Club badges | Working. Development only, refused when `APP_ENV=production` |
| Demo league | Fictional | A sample for tests and first looks | Working, always labelled |

**Considered and not used**

- `salimt/football-datasets`, named in the brief, is published as CC0, but its contents come from Transfermarkt. The publisher may not be able to grant that licence, so none of it is loaded.
- Sportmonks and Sportradar were compared on paper only.

## Corrected source data

- **Shot locations.** Since June 2026, 11footy shots without expected goals are measured from the wrong goal at half scale. They are recognised by their average distance in each match and converted back. The check: penalties land on the same spot as in every other match.
- **Repeated shots.** 11footy merges two feeds. Where both list the same shot, the copy without expected goals is dropped.

## How licences are enforced

`src/server/providers/registry.ts` gives each source one of three uses:

| Use | Sources | Rule |
|---|---|---|
| Any | Fjelstul, openfootball, Wikimedia, Wikipedia, football-data.org, API-Football | Always loads |
| Non-commercial | 11footy | Needs `ALLOW_NONCOMMERCIAL_DATA=true` |
| Development | TheSportsDB badges | Refused when `APP_ENV=production` |
| Local research | StatsBomb | Also refused when `APP_ENV=production` |

`npm run licences:check` inspects the database and fails if it holds something this environment may not use. Run it before every release.

Advertising, subscriptions or sponsorship can make a site commercial. Before earning anything from Footlander, set `ALLOW_NONCOMMERCIAL_DATA=false`, start from an empty database, and use a paid provider.

**Credit.** Credits appear on pages and at `/data-sources`. StatsBomb also asks for its logo on published analysis; the logo is not bundled, so add it from its media pack before publishing anything. Adapted Fjelstul data must be shared under the same licence.

## Photos

Wikidata links footballers to photos on Wikimedia Commons. A photo is used only when the birth date and name both match, the licence is free (CC BY, CC BY-SA, CC0 or public domain), and the player is at least 18. Photos are linked from Wikimedia, not copied. A free licence covers the photographer's rights, not the player's own image rights, so take advice before using photos in advertising.

## Club histories and titles

`npm run ingest -- wikipedia` matches each club to its article by name, and by country or founding year as well. Clubs that stay uncertain are left without one. Run it again to refresh articles older than 25 days, or add `--refresh` for all of them.

Titles come from each trophy's own list of winners. A club's row is used only when its winning years add up to the number of wins beside them. They cover European and world trophies, league titles in 25 countries, and the national cups of 12. Regional, lower-division and friendly tournaments are left out.

The text is shortened from Wikipedia and stays under CC BY-SA 4.0, so keep the credit and link if you change the page.

## Season figures

11footy keeps season totals and match events apart, and its totals have holes. After each import `reconcileSeasons` counts goals and penalties from the matches, and clears assists, cards, shots and fouls for seasons where they are zero for everyone or cover under 90% of the goals (70% in cups, whose qualifying rounds are left out). Starts are cleared for seasons with more than eleven a side.

## Player careers

`npm run ingest -- careers` reads each player's Wikipedia article for the present club, club history, senior caps and the "Career total" row. An article is used only when its birth date is the player's, or the present club agrees where we have no date. A total is used only when league, cups and continental matches add up to it within 1% (long tables often carry a slip of a match or two), the league part covers the clubs in the facts box, and it is not below our own count.

It covers players of the last four seasons and those with 100 or more matches here. Everyone else's card says it counts only the competitions we hold. Assists are never in the article, so they stay a minimum, marked with a plus.

The same job first separates namesakes that a source or an earlier match joined, such as a 1962 World Cup player and the midfielder Rodri. A season at which the player would have been under 15, or past 43 (46 for goalkeepers), belongs to someone else, who gets a record of their own.

## Club badges

Badges are the clubs' trademarks. They are shown unaltered, only to identify the club, and linked from the source.

- In development they come from TheSportsDB: `npm run ingest -- thesportsdb`.
- With a football-data.org key, its badges replace them for every club it covers.
- Before going public, add that key or a paid TheSportsDB plan, clear the old ones with `UPDATE "Team" SET "badgeUrl" = NULL, "badgeSource" = NULL WHERE "badgeSource" = 'thesportsdb'`, and run `npm run licences:check`. Clubs that left these leagues some years ago have no badge in this source and get a plain shield. Advertising or merchandise needs the clubs' permission.

## Turning on live scores

**Free:** register at [football-data.org](https://www.football-data.org/client/register) and put the token in `.env` as `FOOTBALL_DATA_KEY`. You get scores and results, with a short delay and no scorers.

**Full detail,** with scorers, line-ups and live fantasy points:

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

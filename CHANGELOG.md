# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- Match pages show both line-ups on a pitch with player pictures, substitutes with who they replaced, the bench, and squads before line-ups are out.
- Profile pictures from Clerk, shown on profiles and in Community, and changed from the account menu, profile or settings.
- Club pages tell the club's story and list its titles, with the seasons they were won in.
- A favourite club, and the clubs you follow with their details, on your profile and in settings.
- A landing page with the scores of matches being played.
- Club badges, from TheSportsDB in development or football-data.org with a key.
- Player photos from Wikimedia Commons, with credits.
- Kick-off, full-time and welcome emails in Footlander's design, off until asked for, with one-click unsubscribe.
- Fantasy games for five leagues, past seasons scored from match records, form, and provisional points during matches.
- football-data.org as a free source of current scores.
- Branded sign-in and sign-up, logo files and app icons.
- `npm run dev` starts the worker too, and both run without Redis.
- A first-run page that prepares the database and imports data.

### Changed

- Everything except live scores, sign-in and the credits now needs an account, in pages and in the API.

### Fixed

- Season goals no longer read 0 where the source had none to give, such as the whole of La Liga, Serie A, Ligue 1 and the Bundesliga before 2004 to 2006. They are counted from the matches.
- Figures nobody recorded show as a dash, not 0. Figures recorded for part of a career say how many matches they cover, and their per-90 rate uses only those.
- Player cards and pages show whole careers, club and country, and the present club. They used to add up only the competitions we hold, which looked like a career total.
- A player who moves to a league we do not hold no longer stays at the old club.
- 57 player records that held two people with the same name are separated, among them Rodri, Sávio, Gerson, Emerson and Joaquín.
- Shot maps of matches since June 2026, where many shots were drawn at the wrong end, and shots counted twice.
- Sign-in no longer waits for a blocked script.
- Pages no longer wait for live updates that Redis cannot deliver.

## [0.1.0] - 2027-01-01

First version.

### Added

- Player catalogue, 3D cards, and profiles with season selection, charts and pitch maps.
- Live match centre with server-sent events, polling fallback and labelled replays.
- Competitions, teams, goal archive, club changes, comparison and analytics.
- Community with polls, predictions and moderation; watchlists and in-app notifications.
- Fantasy football with an append-only scoring ledger and private leagues.
- Importers for 11footy, StatsBomb Open Data, the Fjelstul World Cup Database and openfootball, with licence checks and identity resolution.
- API-Football adapter, not yet tested with a real key.
- Container images, CI, health check, structured logs, error reporting and a backup script.

### Notes

- Commit `77e258c` is titled as tests, but also contains the demo league, security headers, search-engine routes and licence check. It was left as it is so that history is not rewritten.

# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and versions follow [Semantic Versioning](https://semver.org).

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
